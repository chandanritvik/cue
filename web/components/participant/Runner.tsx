import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  MousePointerClick,
  Pause,
  Play,
  ShieldCheck,
  Square,
  Timer,
  TriangleAlert,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type {
  Participant,
  PublicStep,
  QuestionKind,
  StepOutcome,
  TestSettings,
} from "@shared/types";
import { Badge, Button, Callout, Card, Input, Modal, Progress, Textarea } from "@/components/ui";
import { Logo } from "@/components/Logo";
import type { SessionRecorder } from "@/lib/recorder";
import type { EventCollector } from "@/lib/events";
import { api, errorMessage } from "@/lib/api";
import { cn, formatClock } from "@/lib/utils";

export interface RunSummary {
  abandoned: boolean;
  durationMs: number;
  recordingBytes: number;
  tasksCompleted: number;
  taskTotal: number;
}

interface RunnerProps {
  test: {
    title: string;
    settings: TestSettings;
    steps: PublicStep[];
    workspaceName: string;
  };
  participant: Participant;
  participantToken: string;
  recorder: SessionRecorder | null;
  collector: EventCollector | null;
  initialRuns: Array<{ stepId: string; outcome: StepOutcome | null; finishedAt: string | null }>;
  preview: boolean;
  onComplete: (summary: RunSummary) => void;
}

function firstUnfinishedIndex(steps: PublicStep[], runs: RunnerProps["initialRuns"]): number {
  const finished = new Set(
    runs.filter((run) => run.outcome && run.finishedAt).map((run) => run.stepId),
  );
  const index = steps.findIndex((step) => !finished.has(step.id));
  return index === -1 ? Math.max(0, steps.length - 1) : index;
}

export function Runner({
  test,
  participant,
  participantToken,
  recorder,
  collector,
  initialRuns,
  preview,
  onComplete,
}: RunnerProps) {
  const steps = test.steps;
  const [index, setIndex] = useState(() => firstUnfinishedIndex(steps, initialRuns));
  const [mode, setMode] = useState<"step" | "ease" | "finishing">("step");
  const [answer, setAnswer] = useState<unknown>(null);
  const [ease, setEase] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [stepStartedAt, setStepStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [confirmStop, setConfirmStop] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [siteOpened, setSiteOpened] = useState(false);
  const [pendingBlocked, setPendingBlocked] = useState(false);
  const [recordingTick, setRecordingTick] = useState(0);

  const tasksCompleted = useRef(0);
  const completing = useRef(false);
  const endedHandled = useRef(false);
  const stepIndexRef = useRef(index);
  stepIndexRef.current = index;

  const step = steps[index];
  const taskTotal = useMemo(() => steps.filter((item) => item.kind === "task").length, [steps]);
  const taskOrdinal =
    step?.kind === "task"
      ? steps.slice(0, index + 1).filter((item) => item.kind === "task").length
      : 0;

  const post = <T,>(path: string, body?: unknown) =>
    api<T>(path, {
      method: "POST",
      ...(body !== undefined ? { body } : {}),
      headers: { "x-participant-token": participantToken },
    });

  // Start the current step on the server so durations are authoritative.
  useEffect(() => {
    const current = steps[index];
    if (!current || mode === "finishing") return;
    setAnswer(null);
    setEase(null);
    setSiteOpened(false);
    setPendingBlocked(false);
    collector?.setStep(current.id);
    let cancelled = false;
    post(`/public/participants/${participant.id}/steps/${current.id}/start`)
      .then(() => {
        if (!cancelled) setStepStartedAt(Date.now());
      })
      .catch((error) => {
        if (!cancelled) toast.error(errorMessage(error));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, participant.id]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (mode === "finishing") return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [mode]);

  const elapsed = stepStartedAt ? now - stepStartedAt : 0;
  const limitMs = step?.kind === "task" && step.timeLimitSec ? step.timeLimitSec * 1000 : 0;
  const timeUp = limitMs > 0 && elapsed > limitMs;

  const recordingState: "off" | "recording" | "paused" | "ended" = !recorder
    ? "off"
    : recorder.isPaused
      ? "paused"
      : recorder.isRecording
        ? "recording"
        : "ended";

  useEffect(() => {
    if (recordingState === "ended" && !endedHandled.current && mode !== "finishing") {
      endedHandled.current = true;
      void recorder
        ?.finish()
        .then(() =>
          toast.info("Recording saved. You can keep going — answers are still collected."),
        )
        .catch((error) => toast.error(errorMessage(error)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordingState, mode]);

  const completeSession = async (abandoned: boolean) => {
    if (completing.current) return;
    completing.current = true;
    setMode("finishing");
    try {
      await collector?.stop();
      let recordingBytes = 0;
      if (recorder && participant.recordingConsent && !preview) {
        try {
          const result = await recorder.finish();
          recordingBytes = result.bytes;
        } catch (error) {
          toast.error(`Recording could not be uploaded: ${errorMessage(error)}`);
        }
      }
      const result = await post<{ durationMs: number; completedAt: string }>(
        `/public/participants/${participant.id}/complete`,
        { abandoned },
      );
      onComplete({
        abandoned,
        durationMs: result.durationMs,
        recordingBytes,
        tasksCompleted: tasksCompleted.current,
        taskTotal,
      });
    } catch (error) {
      completing.current = false;
      setMode("step");
      toast.error(errorMessage(error));
    }
  };

  const finishStep = async (
    outcome: StepOutcome,
    easeValue: number | null,
    answerValue?: unknown,
  ) => {
    if (!step || submitting) return;
    setSubmitting(true);
    try {
      await post(`/public/participants/${participant.id}/steps/${step.id}/finish`, {
        outcome,
        ease: easeValue,
        ...(answerValue !== undefined ? { answer: answerValue } : {}),
      });
      if (step.kind === "task" && outcome === "completed") tasksCompleted.current += 1;
      const next = index + 1;
      if (next >= steps.length) {
        await completeSession(false);
      } else {
        setIndex(next);
        setMode("step");
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const submitTask = (outcome: "completed" | "abandoned") => {
    if (!step || step.kind !== "task") return;
    if (outcome === "completed" && step.config.ease) {
      setMode("ease");
      return;
    }
    void finishStep(outcome, null);
  };

  const submitQuestion = () => {
    if (!step || step.kind !== "question") return;
    if (step.config.required && !hasAnswer(answer, step.config.questionKind)) {
      setPendingBlocked(true);
      return;
    }
    void finishStep("completed", null, answer ?? null);
  };

  const stopRecording = async () => {
    setConfirmStop(false);
    endedHandled.current = true;
    try {
      await recorder?.finish();
      setRecordingTick((tick) => tick + 1);
      toast.success("Recording saved. The session will continue without video.");
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const pauseRecording = () => {
    if (!recorder) return;
    if (recorder.isPaused) {
      recorder.resume();
      collector?.mark("recording_resumed");
    } else {
      recorder.pause();
      collector?.mark("recording_paused");
    }
    setRecordingTick((tick) => tick + 1);
  };

  if (!step || mode === "finishing") {
    return (
      <div className="grid min-h-screen place-items-center bg-canvas px-4">
        <div className="flex flex-col items-center gap-4 text-center">
          <Logo markClassName="h-10 w-10" />
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
          <div>
            <p className="text-sm font-semibold">Finishing up</p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted">
              Uploading your recording and saving answers. Keep this tab open for a moment.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas pb-24">
      <header className="sticky top-0 z-20 border-b border-line bg-canvas/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-2.5">
          <Logo compact markClassName="h-6 w-6" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-medium text-muted">{test.title}</p>
            <div className="mt-1 flex items-center gap-2">
              <Progress
                value={((index + (mode === "ease" ? 0.5 : 0)) / steps.length) * 100}
                className="h-1"
              />
              <span className="shrink-0 text-[10px] text-faint">
                {index + 1}/{steps.length}
              </span>
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Leave study"
            onClick={() => setConfirmLeave(true)}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 pt-6">
        {preview ? (
          <Callout tone="brand" icon={ShieldCheck} className="mb-4">
            Preview mode. This session is not counted in your metrics and no video is uploaded.
          </Callout>
        ) : null}

        {mode === "ease" ? (
          <EaseCard
            value={ease}
            onChange={setEase}
            submitting={submitting}
            onSkip={() => void finishStep("completed", null)}
            onSubmit={() => void finishStep("completed", ease)}
            isLast={index + 1 >= steps.length}
          />
        ) : step.kind === "task" ? (
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
              <Badge tone="brand">
                Task {taskOrdinal} of {taskTotal}
              </Badge>
              <div
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px]",
                  timeUp
                    ? "border-danger/30 bg-danger-soft text-danger"
                    : "border-line bg-panel-2 text-muted",
                )}
              >
                {limitMs > 0 ? <Timer className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                {limitMs > 0
                  ? timeUp
                    ? "Time is up"
                    : `${formatClock(Math.max(0, limitMs - elapsed))} left`
                  : formatClock(elapsed)}
              </div>
            </div>

            <div className="p-5 sm:p-7">
              <h1 className="text-balance text-2xl font-semibold leading-tight tracking-tight sm:text-[28px]">
                {step.title}
              </h1>
              {step.description ? (
                <p className="mt-3 whitespace-pre-wrap text-[15px] leading-relaxed text-muted">
                  {step.description}
                </p>
              ) : null}
              {"hint" in step.config && step.config.hint ? (
                <Callout tone="neutral" icon={MousePointerClick} className="mt-4">
                  {step.config.hint}
                </Callout>
              ) : null}

              {step.url ? (
                <div className="mt-5">
                  <a
                    href={step.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setSiteOpened(true)}
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-brand-ink shadow-sm hover:bg-brand-strong"
                  >
                    <ExternalLink className="h-4 w-4" />
                    Open the website
                  </a>
                  {siteOpened ? (
                    <p className="mt-2 text-[12px] leading-relaxed text-muted">
                      The site opened in a new tab. Cue is still recording — come back here when
                      you’re finished.
                    </p>
                  ) : null}
                </div>
              ) : null}

              {timeUp ? (
                <Callout tone="warning" icon={TriangleAlert} className="mt-5">
                  You’ve reached the suggested time for this task. You can still finish it, or move
                  on.
                </Callout>
              ) : null}
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-line bg-panel-2/40 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              {!("hideAbandon" in step.config && step.config.hideAbandon) ? (
                <Button
                  variant="ghost"
                  onClick={() => submitTask("abandoned")}
                  disabled={submitting}
                >
                  I couldn’t do it
                </Button>
              ) : (
                <span />
              )}
              <Button
                variant="primary"
                size="lg"
                loading={submitting}
                onClick={() => submitTask("completed")}
              >
                I’ve finished
                <CheckCircle2 className="h-4 w-4" />
              </Button>
            </div>
          </Card>
        ) : (
          <QuestionCard
            step={step}
            answer={answer}
            setAnswer={setAnswer}
            blocked={pendingBlocked}
            submitting={submitting}
            isLast={index + 1 >= steps.length}
            onSubmit={submitQuestion}
            onSkip={() => void finishStep("skipped", null, null)}
          />
        )}

        <p className="mx-auto mt-5 flex max-w-md items-center justify-center gap-1.5 text-center text-[11px] leading-relaxed text-faint">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
          {participant.recordingConsent
            ? "Recorded with consent. Stored on the researcher’s own server."
            : "No video is being recorded for this session."}
        </p>
      </main>

      {recordingState !== "off" ? (
        <div
          data-no-track
          className="fixed bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-line bg-panel/95 px-2.5 py-1.5 shadow-pop backdrop-blur"
        >
          <span
            className={cn(
              "ml-1 h-2 w-2 rounded-full",
              recordingState === "recording"
                ? "pulse-dot bg-danger"
                : recordingState === "paused"
                  ? "bg-warning"
                  : "bg-muted",
            )}
          />
          <span className="text-[11px] font-medium text-ink">
            {recordingState === "recording"
              ? "Recording"
              : recordingState === "paused"
                ? "Paused"
                : "Recording saved"}
          </span>
          <span className="font-mono text-[11px] text-faint">
            {formatClock(recorder?.elapsedMs ?? 0)}
          </span>
          {recordingState === "recording" || recordingState === "paused" ? (
            <>
              <button
                type="button"
                onClick={pauseRecording}
                className="grid h-7 w-7 place-items-center rounded-full text-muted transition-colors hover:bg-panel-2 hover:text-ink"
                aria-label={recordingState === "paused" ? "Resume recording" : "Pause recording"}
                title={recordingState === "paused" ? "Resume" : "Pause"}
              >
                {recordingState === "paused" ? (
                  <Play className="h-3.5 w-3.5" />
                ) : (
                  <Pause className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setConfirmStop(true)}
                className="grid h-7 w-7 place-items-center rounded-full text-muted transition-colors hover:bg-danger-soft hover:text-danger"
                aria-label="Stop recording"
                title="Stop recording"
              >
                <Square className="h-3 w-3 fill-current" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmLeave(true)}
              className="rounded-full px-2 py-1 text-[11px] font-medium text-muted hover:bg-panel-2 hover:text-ink"
            >
              Finish
            </button>
          )}
          <span className="sr-only">{recordingTick}</span>
        </div>
      ) : null}

      <Modal
        open={confirmStop}
        onOpenChange={setConfirmStop}
        title="Stop recording?"
        description="The video will be saved and the study will continue without recording. Your answers still count."
        footer={
          <>
            <Button onClick={() => setConfirmStop(false)}>Keep recording</Button>
            <Button variant="danger" onClick={() => void stopRecording()}>
              Stop recording
            </Button>
          </>
        }
      />

      <Modal
        open={confirmLeave}
        onOpenChange={setConfirmLeave}
        title="Leave the study?"
        description="Your answers so far are saved, but this session will be marked as abandoned. The researcher may not count it."
        footer={
          <>
            <Button onClick={() => setConfirmLeave(false)}>Keep going</Button>
            <Button variant="danger" onClick={() => void completeSession(true)}>
              Leave study
            </Button>
          </>
        }
      />
    </div>
  );
}

function hasAnswer(value: unknown, kind: QuestionKind): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "number") return true;
  return false;
}

function EaseCard({
  value,
  onChange,
  onSkip,
  onSubmit,
  submitting,
  isLast,
}: {
  value: number | null;
  onChange: (value: number) => void;
  onSkip: () => void;
  onSubmit: () => void;
  submitting: boolean;
  isLast: boolean;
}) {
  return (
    <Card className="mx-auto overflow-hidden">
      <div className="p-6 text-center sm:p-8">
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-brand">
          One quick question
        </p>
        <h1 className="mt-2 text-xl font-semibold tracking-tight sm:text-2xl">
          How easy was that task?
        </h1>
        <p className="mt-1.5 text-sm text-muted">
          Don’t overthink it — your first instinct is best.
        </p>

        <div data-no-track className="mt-6 flex justify-center gap-1.5">
          {[1, 2, 3, 4, 5, 6, 7].map((rating) => (
            <button
              key={rating}
              type="button"
              onClick={() => onChange(rating)}
              className={cn(
                "grid h-11 w-11 place-items-center rounded-xl border text-sm font-semibold transition-all",
                value === rating
                  ? "border-brand bg-brand text-brand-ink shadow-sm ring-brand"
                  : "border-line bg-panel text-muted hover:border-brand/50 hover:text-ink",
              )}
              aria-pressed={value === rating}
            >
              {rating}
            </button>
          ))}
        </div>
        <div className="mt-2 flex justify-between px-1 text-[10px] text-faint">
          <span>Very difficult</span>
          <span>Very easy</span>
        </div>

        <div className="mt-6 flex flex-col items-center gap-2">
          <Button
            variant="primary"
            size="lg"
            className="w-full max-w-xs"
            disabled={value === null}
            loading={submitting}
            onClick={onSubmit}
          >
            {isLast ? "Finish study" : "Continue"}
            <ArrowRight className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="sm" onClick={onSkip} disabled={submitting}>
            Skip this question
          </Button>
        </div>
      </div>
    </Card>
  );
}

function QuestionCard({
  step,
  answer,
  setAnswer,
  blocked,
  submitting,
  isLast,
  onSubmit,
  onSkip,
}: {
  step: Extract<PublicStep, { kind: "question" }>;
  answer: unknown;
  setAnswer: (value: unknown) => void;
  blocked: boolean;
  submitting: boolean;
  isLast: boolean;
  onSubmit: () => void;
  onSkip: () => void;
}) {
  const config = step.config;
  const kind = config.questionKind;

  return (
    <Card className="mx-auto overflow-hidden">
      <div className="p-5 sm:p-7">
        <Badge tone="neutral">Question</Badge>
        <h1 className="mt-2.5 text-xl font-semibold leading-tight tracking-tight sm:text-2xl">
          {step.title}
        </h1>
        {step.description ? (
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-muted">
            {step.description}
          </p>
        ) : null}

        <div className="mt-5">
          {kind === "scale" ? (
            <div data-no-track className="flex flex-wrap gap-1.5">
              {Array.from({ length: Math.max(2, config.max - config.min + 1) }, (_, offset) => {
                const value = config.min + offset;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setAnswer(value)}
                    className={cn(
                      "grid h-10 min-w-10 place-items-center rounded-lg border px-2 text-sm font-medium transition-all",
                      answer === value
                        ? "border-brand bg-brand text-brand-ink"
                        : "border-line bg-panel text-muted hover:border-brand/50 hover:text-ink",
                    )}
                    aria-pressed={answer === value}
                  >
                    {value}
                  </button>
                );
              })}
            </div>
          ) : null}

          {kind === "scale" && (config.minLabel || config.maxLabel) ? (
            <div className="mt-2 flex justify-between text-[10.5px] text-faint">
              <span>{config.minLabel}</span>
              <span>{config.maxLabel}</span>
            </div>
          ) : null}

          {kind === "single" ? (
            <div data-no-track className="space-y-1.5">
              {config.options.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setAnswer(option)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-[13.5px] transition-colors",
                    answer === option
                      ? "border-brand bg-brand-soft text-ink"
                      : "border-line bg-panel text-muted hover:border-line-strong hover:text-ink",
                  )}
                >
                  <span
                    className={cn(
                      "grid h-4 w-4 place-items-center rounded-full border",
                      answer === option ? "border-brand" : "border-line-strong",
                    )}
                  >
                    {answer === option ? <span className="h-2 w-2 rounded-full bg-brand" /> : null}
                  </span>
                  {option}
                </button>
              ))}
            </div>
          ) : null}

          {kind === "multi" ? (
            <div data-no-track className="space-y-1.5">
              {config.options.map((option) => {
                const current = Array.isArray(answer) ? (answer as string[]) : [];
                const checked = current.includes(option);
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() =>
                      setAnswer(
                        checked ? current.filter((item) => item !== option) : [...current, option],
                      )
                    }
                    className={cn(
                      "flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-[13.5px] transition-colors",
                      checked
                        ? "border-brand bg-brand-soft text-ink"
                        : "border-line bg-panel text-muted hover:border-line-strong hover:text-ink",
                    )}
                  >
                    <span
                      className={cn(
                        "grid h-4 w-4 place-items-center rounded border",
                        checked ? "border-brand bg-brand text-brand-ink" : "border-line-strong",
                      )}
                    >
                      {checked ? <CheckCircle2 className="h-3 w-3" /> : null}
                    </span>
                    {option}
                  </button>
                );
              })}
            </div>
          ) : null}

          {kind === "text" ? (
            <Input
              value={typeof answer === "string" ? answer : ""}
              maxLength={config.maxLength}
              onChange={(event) => setAnswer(event.target.value)}
              placeholder="Type your answer"
              autoFocus
            />
          ) : null}

          {kind === "long_text" ? (
            <Textarea
              value={typeof answer === "string" ? answer : ""}
              maxLength={config.maxLength}
              onChange={(event) => setAnswer(event.target.value)}
              rows={5}
              placeholder="Type your answer"
              autoFocus
            />
          ) : null}

          {kind === "text" || kind === "long_text" ? (
            <p className="mt-1 text-right text-[10px] text-faint">
              {typeof answer === "string" ? answer.length : 0}/{config.maxLength}
            </p>
          ) : null}

          {blocked && config.required ? (
            <p className="mt-2 text-[12px] text-danger">Please answer before continuing.</p>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col-reverse gap-2 border-t border-line bg-panel-2/40 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        {!config.required ? (
          <Button variant="ghost" onClick={onSkip} disabled={submitting}>
            Skip
          </Button>
        ) : (
          <span />
        )}
        <Button variant="primary" size="lg" loading={submitting} onClick={onSubmit}>
          {isLast ? "Finish study" : "Continue"}
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </Card>
  );
}
