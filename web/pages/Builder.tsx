import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlignLeft,
  ArrowDown,
  ArrowUp,
  Check,
  CircleHelp,
  GripVertical,
  ListChecks,
  Loader2,
  MousePointerClick,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type { QuestionConfig, QuestionKind, TaskConfig, TestStep } from "@shared/types";
import {
  Badge,
  Button,
  Callout,
  Card,
  Field,
  Input,
  Modal,
  Select,
  Skeleton,
  Switch,
  Textarea,
} from "@/components/ui";
import { PageContainer } from "@/components/AppShell";
import { keys, useTest } from "@/lib/queries";
import type { TestResponse } from "@/lib/types";
import { api, errorMessage } from "@/lib/api";
import { cn, questionKindLabel } from "@/lib/utils";

type SaveState = "idle" | "saving" | "saved" | "error";

interface Draft {
  title: string;
  description: string;
  url: string;
  timeLimitSec: string;
  task: TaskConfig;
  question: QuestionConfig;
}

function toDraft(step: TestStep): Draft {
  return {
    title: step.title,
    description: step.description,
    url: step.kind === "task" ? (step.url ?? "") : "",
    timeLimitSec: step.timeLimitSec ? String(step.timeLimitSec) : "",
    task: step.kind === "task" ? step.config : { ease: true, hideAbandon: false, hint: "" },
    question:
      step.kind === "question"
        ? step.config
        : {
            questionKind: "scale",
            options: [],
            min: 1,
            max: 7,
            minLabel: "",
            maxLabel: "",
            maxLength: 500,
            required: true,
          },
  };
}

export function Builder() {
  const { testId } = useParams();
  const queryClient = useQueryClient();
  const { data, isLoading } = useTest(testId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [deleteTarget, setDeleteTarget] = useState<TestStep | null>(null);

  const draftRef = useRef<Draft | null>(null);
  const stepIdRef = useRef<string | null>(null);
  const kindRef = useRef<"task" | "question">("task");
  const timerRef = useRef<number | null>(null);
  const testIdRef = useRef(testId);
  testIdRef.current = testId;

  const steps = data?.test.steps ?? [];
  const selected = steps.find((step) => step.id === selectedId) ?? null;

  useEffect(() => {
    if (!selectedId && steps[0]) setSelectedId(steps[0].id);
  }, [steps, selectedId]);

  useEffect(() => {
    if (!selected) return;
    if (stepIdRef.current === selected.id) return;
    stepIdRef.current = selected.id;
    kindRef.current = selected.kind;
    const next = toDraft(selected);
    draftRef.current = next;
    setDraft(next);
    setSaveState("idle");
  }, [selected]);

  const persist = async (value: Draft) => {
    const id = stepIdRef.current;
    const currentTestId = testIdRef.current;
    if (!id || !currentTestId) return;
    try {
      await api(`/tests/${currentTestId}/steps/${id}`, {
        method: "PATCH",
        body: {
          title: value.title.trim() || "Untitled step",
          description: value.description,
          url: kindRef.current === "task" ? value.url.trim() || null : null,
          timeLimitSec: value.timeLimitSec.trim() ? Number(value.timeLimitSec) : null,
          config: kindRef.current === "task" ? value.task : value.question,
        },
      });
      setSaveState("saved");
      queryClient.invalidateQueries({ queryKey: ["test", currentTestId] });
    } catch (error) {
      setSaveState("error");
      toast.error(errorMessage(error));
    }
  };

  const scheduleSave = (value: Draft) => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    setSaveState("saving");
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void persist(value);
    }, 700);
  };

  const flush = () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
      if (draftRef.current) void persist(draftRef.current);
    }
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        if (draftRef.current) void persist(draftRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = (patch: Partial<Draft>) => {
    if (!draftRef.current) return;
    const next = { ...draftRef.current, ...patch };
    draftRef.current = next;
    setDraft(next);
    scheduleSave(next);
  };

  const addStep = useMutation({
    mutationFn: (kind: "task" | "question") =>
      api<{ step: TestStep }>(`/tests/${testId}/steps`, {
        method: "POST",
        body: selected ? { kind, position: selected.position + 1 } : { kind },
      }),
    onSuccess: (result) => {
      flush();
      // Insert into the cache immediately so the selection survives the refetch.
      queryClient.setQueryData<TestResponse>(keys.test(testId ?? ""), (current) => {
        if (!current) return current;
        const steps = [...current.test.steps];
        steps.splice(result.step.position, 0, result.step);
        return {
          ...current,
          test: {
            ...current.test,
            steps: steps.map((step, index) => ({ ...step, position: index })),
          },
        };
      });
      setSelectedId(result.step.id);
      stepIdRef.current = result.step.id;
      kindRef.current = result.step.kind;
      const draft = toDraft(result.step);
      draftRef.current = draft;
      setDraft(draft);
      queryClient.invalidateQueries({ queryKey: ["test", testId] });
      toast.success(result.step.kind === "task" ? "Task added" : "Question added");
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const removeStep = useMutation({
    mutationFn: (id: string) => api(`/tests/${testId}/steps/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      setDeleteTarget(null);
      setSelectedId(null);
      stepIdRef.current = null;
      queryClient.invalidateQueries({ queryKey: ["test", testId] });
      toast.success("Step removed");
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const reorder = useMutation({
    mutationFn: (ids: string[]) =>
      api(`/tests/${testId}/steps/reorder`, { method: "POST", body: { ids } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["test", testId] }),
    onError: (error) => toast.error(errorMessage(error)),
  });

  const move = (step: TestStep, direction: -1 | 1) => {
    const index = steps.findIndex((item) => item.id === step.id);
    const target = index + direction;
    if (target < 0 || target >= steps.length) return;
    const ids = steps.map((item) => item.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved!);
    reorder.mutate(ids);
  };

  const select = (id: string) => {
    flush();
    setSelectedId(id);
  };

  if (isLoading) {
    return (
      <PageContainer>
        <Skeleton className="h-64" />
      </PageContainer>
    );
  }

  const test = data?.test;

  return (
    <PageContainer>
      {test?.status === "draft" ? (
        <Callout
          tone="warning"
          icon={CircleHelp}
          className="mb-4"
          action={
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                api(`/tests/${testId}`, { method: "PATCH", body: { status: "live" } })
                  .then(() => {
                    queryClient.invalidateQueries({ queryKey: ["test", testId] });
                    queryClient.invalidateQueries({ queryKey: ["tests"] });
                    toast.success("Study published");
                  })
                  .catch((error) => toast.error(errorMessage(error)));
              }}
            >
              Publish
            </Button>
          }
        >
          This study is a draft. Only you can preview it until you publish.
        </Callout>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[290px_1fr]">
        <div className="space-y-3">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
              <span className="text-xs font-semibold text-ink">Steps</span>
              <span className="text-[11px] text-faint">{steps.length}</span>
            </div>

            <div className="p-1.5">
              {steps.length === 0 ? (
                <p className="px-3 py-6 text-center text-xs text-muted">
                  Add your first task below.
                </p>
              ) : null}
              <ul className="space-y-0.5">
                {steps.map((step, index) => {
                  const active = step.id === selectedId;
                  return (
                    <li key={step.id}>
                      <div
                        className={cn(
                          "group flex items-center gap-1.5 rounded-lg px-1.5 py-1.5 transition-colors",
                          active ? "bg-brand-soft" : "hover:bg-panel-2",
                        )}
                      >
                        <span className="w-4 shrink-0 text-center text-[10px] font-medium text-faint">
                          {index + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => select(step.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <span
                            className={cn(
                              "flex items-center gap-1.5 truncate text-[12.5px] font-medium",
                              active ? "text-brand" : "text-ink",
                            )}
                          >
                            {step.kind === "task" ? (
                              <MousePointerClick className="h-3.5 w-3.5 shrink-0 opacity-70" />
                            ) : (
                              <CircleHelp className="h-3.5 w-3.5 shrink-0 opacity-70" />
                            )}
                            <span className="truncate">{step.title}</span>
                          </span>
                        </button>
                        <div className="flex shrink-0 items-center opacity-0 transition-opacity group-hover:opacity-100">
                          <button
                            type="button"
                            aria-label="Move up"
                            disabled={index === 0}
                            onClick={() => move(step, -1)}
                            className="rounded p-0.5 text-faint hover:text-ink disabled:opacity-30"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            aria-label="Move down"
                            disabled={index === steps.length - 1}
                            onClick={() => move(step, 1)}
                            className="rounded p-0.5 text-faint hover:text-ink disabled:opacity-30"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            aria-label="Delete step"
                            onClick={() => setDeleteTarget(step)}
                            className="rounded p-0.5 text-faint hover:text-danger"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="space-y-1.5 border-t border-line p-2">
              <Button
                variant="secondary"
                size="sm"
                className="w-full justify-start"
                loading={addStep.isPending && addStep.variables === "task"}
                onClick={() => addStep.mutate("task")}
              >
                <Plus className="h-3.5 w-3.5" />
                Add task
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start"
                loading={addStep.isPending && addStep.variables === "question"}
                onClick={() => addStep.mutate("question")}
              >
                <Plus className="h-3.5 w-3.5" />
                Add question
              </Button>
            </div>
          </Card>

          <div className="hidden rounded-xl border border-dashed border-line p-3 text-[11px] leading-relaxed text-faint lg:block">
            <p className="mb-1 flex items-center gap-1.5 font-medium text-muted">
              <GripVertical className="h-3 w-3" /> Tips
            </p>
            Tasks are goals, not instructions. “Find the annual plan” beats “Click Pricing, then
            Annual”. Keep studies to 3–5 tasks.
          </div>
        </div>

        <div className="min-w-0">
          {selected && draft ? (
            <Card className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
                <div className="flex items-center gap-2">
                  <Badge tone={selected.kind === "task" ? "brand" : "neutral"}>
                    {selected.kind === "task" ? "Task" : "Question"}
                  </Badge>
                  <span className="text-[11px] text-faint">Step {selected.position + 1}</span>
                </div>
                <div className="flex items-center gap-3">
                  <SaveIndicator state={saveState} />
                  <Button
                    variant="danger-ghost"
                    size="sm"
                    onClick={() => setDeleteTarget(selected)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                </div>
              </div>

              <div className="space-y-5 p-5">
                <Field label="Title" htmlFor="step-title" hint={`${draft.title.length}/200`}>
                  <Input
                    id="step-title"
                    value={draft.title}
                    maxLength={200}
                    onChange={(event) => update({ title: event.target.value })}
                    placeholder={
                      selected.kind === "task"
                        ? "Find the annual pricing page"
                        : "How easy was that?"
                    }
                  />
                </Field>

                <Field
                  label="Description"
                  htmlFor="step-description"
                  description={
                    selected.kind === "task"
                      ? "Context for the participant. Avoid revealing the exact clicks."
                      : "Optional extra context for the question."
                  }
                >
                  <Textarea
                    id="step-description"
                    value={draft.description}
                    rows={3}
                    maxLength={3000}
                    onChange={(event) => update({ description: event.target.value })}
                    placeholder={
                      selected.kind === "task"
                        ? "Imagine you are evaluating this product for your team…"
                        : ""
                    }
                  />
                </Field>

                {selected.kind === "task" ? (
                  <TaskFields draft={draft} update={update} />
                ) : (
                  <QuestionFields draft={draft} update={update} />
                )}
              </div>
            </Card>
          ) : (
            <Card className="grid min-h-72 place-items-center p-8 text-center">
              <div>
                <div className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-panel-2 text-muted">
                  <ListChecks className="h-5 w-5" />
                </div>
                <h3 className="mt-3 text-sm font-semibold">Nothing selected</h3>
                <p className="mt-1 text-sm text-muted">Add a task or choose a step to edit it.</p>
                <Button
                  variant="primary"
                  size="sm"
                  className="mt-4"
                  onClick={() => addStep.mutate("task")}
                  loading={addStep.isPending}
                >
                  <Plus className="h-3.5 w-3.5" /> Add task
                </Button>
              </div>
            </Card>
          )}
        </div>
      </div>

      <Modal
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Remove this step?"
        description={
          deleteTarget
            ? `“${deleteTarget.title}” will be removed, along with task results recorded for this step. This cannot be undone.`
            : ""
        }
        footer={
          <>
            <Button onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button
              variant="danger"
              loading={removeStep.isPending}
              onClick={() => deleteTarget && removeStep.mutate(deleteTarget.id)}
            >
              Remove step
            </Button>
          </>
        }
      />
    </PageContainer>
  );
}

function SaveIndicator({ state }: { state: SaveState }) {
  if (state === "saving")
    return (
      <span className="flex items-center gap-1 text-[11px] text-muted">
        <Loader2 className="h-3 w-3 animate-spin" /> Saving
      </span>
    );
  if (state === "saved")
    return (
      <span className="flex items-center gap-1 text-[11px] text-success">
        <Check className="h-3 w-3" /> Saved
      </span>
    );
  if (state === "error") return <span className="text-[11px] text-danger">Not saved — retry</span>;
  return <span className="text-[11px] text-faint">Autosaves</span>;
}

function TaskFields({ draft, update }: { draft: Draft; update: (patch: Partial<Draft>) => void }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
        <Field
          label="Target URL"
          htmlFor="task-url"
          hint="Optional"
          description="Opening this link starts a new tab. Screen recording continues."
        >
          <Input
            id="task-url"
            type="url"
            value={draft.url}
            onChange={(event) => update({ url: event.target.value })}
            placeholder="https://yourapp.com/pricing"
          />
        </Field>
        <Field label="Time limit" htmlFor="task-time" hint="seconds">
          <Input
            id="task-time"
            type="number"
            min={0}
            max={7200}
            value={draft.timeLimitSec}
            onChange={(event) => update({ timeLimitSec: event.target.value })}
            placeholder="None"
          />
        </Field>
      </div>

      <Field label="Hint shown after the task" htmlFor="task-hint" hint="Optional">
        <Input
          id="task-hint"
          value={draft.task.hint}
          maxLength={500}
          onChange={(event) => update({ task: { ...draft.task, hint: event.target.value } })}
          placeholder="It’s okay to explore. Think aloud if you can."
        />
      </Field>

      <div className="space-y-2 rounded-xl border border-line bg-panel-2/40 p-3.5">
        <ToggleRow
          title="Ask the single ease question"
          description="After the task, ask “How easy was that?” on a 1–7 scale."
          checked={draft.task.ease}
          onChange={(checked) => update({ task: { ...draft.task, ease: checked } })}
        />
        <ToggleRow
          title="Show “I couldn’t do it”"
          description="Let participants abandon instead of pretending to succeed."
          checked={!draft.task.hideAbandon}
          onChange={(checked) => update({ task: { ...draft.task, hideAbandon: !checked } })}
        />
      </div>
    </>
  );
}

function QuestionFields({
  draft,
  update,
}: {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
}) {
  const question = draft.question;
  const setQuestion = (patch: Partial<QuestionConfig>) =>
    update({ question: { ...question, ...patch } });

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <Field label="Answer type" htmlFor="question-kind">
          <Select
            id="question-kind"
            value={question.questionKind}
            onChange={(event) => {
              const questionKind = event.target.value as QuestionKind;
              const needsOptions = questionKind === "single" || questionKind === "multi";
              setQuestion({
                questionKind,
                ...(needsOptions && question.options.length === 0
                  ? { options: ["Option 1", "Option 2"] }
                  : {}),
              });
            }}
          >
            {(["scale", "single", "multi", "text", "long_text"] as QuestionKind[]).map((kind) => (
              <option key={kind} value={kind}>
                {questionKindLabel(kind)}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex h-9 items-center gap-2 rounded-lg border border-line bg-panel px-3">
          <span className="text-[13px] text-muted">Required</span>
          <Switch
            checked={question.required}
            onCheckedChange={(checked) => setQuestion({ required: checked })}
            aria-label="Required question"
          />
        </div>
      </div>

      {(question.questionKind === "single" || question.questionKind === "multi") && (
        <Field label="Choices" description="Participants pick one or several of these.">
          <div className="space-y-1.5">
            {question.options.map((option, index) => (
              <div key={index} className="flex items-center gap-1.5">
                <Input
                  value={option}
                  onChange={(event) => {
                    const options = [...question.options];
                    options[index] = event.target.value;
                    setQuestion({ options });
                  }}
                  placeholder={`Choice ${index + 1}`}
                />
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Remove choice"
                  onClick={() =>
                    setQuestion({ options: question.options.filter((_, i) => i !== index) })
                  }
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setQuestion({ options: [...question.options, ""] })}
            >
              <Plus className="h-3.5 w-3.5" /> Add choice
            </Button>
          </div>
        </Field>
      )}

      {question.questionKind === "scale" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Scale range">
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={0}
                max={9}
                value={question.min}
                onChange={(event) => setQuestion({ min: Number(event.target.value) })}
                aria-label="Minimum value"
              />
              <span className="text-xs text-faint">to</span>
              <Input
                type="number"
                min={1}
                max={10}
                value={question.max}
                onChange={(event) => setQuestion({ max: Number(event.target.value) })}
                aria-label="Maximum value"
              />
            </div>
          </Field>
          <Field label="End labels" hint="Optional">
            <div className="flex items-center gap-2">
              <Input
                value={question.minLabel}
                maxLength={80}
                onChange={(event) => setQuestion({ minLabel: event.target.value })}
                placeholder="Very difficult"
              />
              <Input
                value={question.maxLabel}
                maxLength={80}
                onChange={(event) => setQuestion({ maxLabel: event.target.value })}
                placeholder="Very easy"
              />
            </div>
          </Field>
        </div>
      )}

      {(question.questionKind === "text" || question.questionKind === "long_text") && (
        <Field label="Maximum characters" htmlFor="question-length">
          <Input
            id="question-length"
            type="number"
            min={1}
            max={5000}
            value={question.maxLength}
            onChange={(event) => setQuestion({ maxLength: Number(event.target.value) })}
            className="max-w-40"
          />
        </Field>
      )}

      <Callout tone="neutral" icon={AlignLeft}>
        Questions are answered inside Cue, after the task. Keep them short and specific.
      </Callout>
    </>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-1">
      <div>
        <p className="text-[13px] font-medium text-ink">{title}</p>
        <p className="text-xs leading-relaxed text-muted">{description}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={title} />
    </div>
  );
}
