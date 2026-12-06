import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  BarChart3,
  Clock,
  Copy,
  FlaskConical,
  MoreHorizontal,
  PencilRuler,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Users,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import {
  Badge,
  Button,
  Card,
  Dropdown,
  EmptyState,
  Field,
  Input,
  Modal,
  Progress,
  Skeleton,
  Stat,
  StatusBadge,
} from "@/components/ui";
import { PageContainer, PageHeading } from "@/components/AppShell";
import { api, errorMessage } from "@/lib/api";
import { useConfig, useStatus, useTests } from "@/lib/queries";
import { percent, relativeTime } from "@/lib/utils";
import type { TestSummary } from "@shared/types";

type Filter = "all" | "live" | "draft" | "closed";

export function Dashboard() {
  const { data, isLoading } = useTests();
  const status = useStatus();
  const config = useConfig();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [deleting, setDeleting] = useState<TestSummary | null>(null);

  useEffect(() => {
    if (params.get("new") === "1") {
      setShowCreate(true);
      const next = new URLSearchParams(params);
      next.delete("new");
      setParams(next, { replace: true });
    }
  }, [params, setParams]);

  const create = useMutation({
    mutationFn: () => api<{ test: { id: string } }>("/tests", { method: "POST", body: { title } }),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["tests"] });
      setShowCreate(false);
      setTitle("");
      navigate(`/app/tests/${result.test.id}/build`);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const duplicate = useMutation({
    mutationFn: (id: string) => api(`/tests/${id}/duplicate`, { method: "POST" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tests"] });
      toast.success("Study duplicated");
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api(`/tests/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tests"] });
      setDeleting(null);
      toast.success("Study deleted");
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const tests = data?.tests ?? [];
  const totals = useMemo(() => {
    const participants = tests.reduce((sum, test) => sum + test.participantCount, 0);
    const completed = tests.reduce((sum, test) => sum + test.completedCount, 0);
    return {
      live: tests.filter((test) => test.status === "live").length,
      participants,
      completionRate: participants > 0 ? (completed / participants) * 100 : 0,
      recordings: tests.reduce((sum, test) => sum + test.recordingCount, 0),
      avgDuration: null as number | null,
    };
  }, [tests]);

  const filtered = tests.filter((test) => {
    if (filter !== "all" && test.status !== filter) return false;
    if (!search.trim()) return true;
    const term = search.trim().toLowerCase();
    return test.title.toLowerCase().includes(term) || test.description.toLowerCase().includes(term);
  });

  const firstName = status.data?.user?.name?.split(" ")[0] ?? "there";

  return (
    <PageContainer>
      <PageHeading
        eyebrow={
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-faint">
            <FlaskConical className="h-3.5 w-3.5" />
            {config.data?.workspaceName ?? "Cue"}
          </span>
        }
        title={`Good to see you, ${firstName}`}
        description="Create a study, share the link, and watch real people use your product."
        actions={
          <Button variant="primary" onClick={() => setShowCreate(true)}>
            <Plus className="h-4 w-4" />
            New study
          </Button>
        }
      />

      {tests.length > 0 ? (
        <div className="mb-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            label="Live studies"
            value={totals.live}
            hint={`${tests.length} total`}
            icon={FlaskConical}
            tone="brand"
          />
          <Stat label="Sessions" value={totals.participants} hint="All time" icon={Users} />
          <Stat
            label="Completion"
            value={percent(totals.completionRate)}
            hint="Across all studies"
            icon={BarChart3}
            tone="success"
          />
          <Stat
            label="Recordings"
            value={totals.recordings}
            hint={`${config.data?.maxRecordingMb ?? 512} MB limit each`}
            icon={Video}
          />
        </div>
      ) : null}

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
        </div>
      ) : tests.length === 0 ? (
        <FirstRun onNew={() => setShowCreate(true)} />
      ) : (
        <>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["all", "live", "draft", "closed"] as Filter[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setFilter(value)}
                  className={
                    "rounded-full border px-3 py-1 text-xs font-medium capitalize transition-colors " +
                    (filter === value
                      ? "border-transparent bg-ink text-canvas"
                      : "border-line bg-panel text-muted hover:border-line-strong hover:text-ink")
                  }
                >
                  {value}
                  <span className="ml-1.5 text-[10px] opacity-60">
                    {value === "all"
                      ? tests.length
                      : tests.filter((test) => test.status === value).length}
                  </span>
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search studies"
                className="pl-8"
              />
            </div>
          </div>

          {filtered.length === 0 ? (
            <Card className="p-2">
              <EmptyState
                icon={Search}
                title="No matching studies"
                description="Try a different search or filter."
              />
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {filtered.map((test) => (
                <TestCard
                  key={test.id}
                  test={test}
                  onDuplicate={() => duplicate.mutate(test.id)}
                  onDelete={() => setDeleting(test)}
                />
              ))}
            </div>
          )}
        </>
      )}

      <Modal
        open={showCreate}
        onOpenChange={setShowCreate}
        title="New usability study"
        description="Give it a working title. You can change everything else in the builder."
        footer={
          <>
            <Button onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={create.isPending}
              onClick={() => create.mutate()}
              disabled={!title.trim()}
            >
              Create study
            </Button>
          </>
        }
      >
        <Field label="Study title" htmlFor="study-title">
          <Input
            id="study-title"
            autoFocus
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="e.g. Checkout flow — first impressions"
            onKeyDown={(event) => {
              if (event.key === "Enter" && title.trim()) create.mutate();
            }}
          />
        </Field>
      </Modal>

      <Modal
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this study?"
        description={`“${deleting?.title}” and all of its sessions and recordings will be permanently deleted. This cannot be undone.`}
        footer={
          <>
            <Button onClick={() => setDeleting(null)}>Cancel</Button>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() => deleting && remove.mutate(deleting.id)}
            >
              Delete study
            </Button>
          </>
        }
      />
    </PageContainer>
  );
}

function TestCard({
  test,
  onDuplicate,
  onDelete,
}: {
  test: TestSummary;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const completion =
    test.participantCount > 0 ? (test.completedCount / test.participantCount) * 100 : 0;

  return (
    <div className="group relative">
      <Link
        to={`/app/tests/${test.id}`}
        className="block rounded-xl border border-line bg-panel p-4 shadow-card transition-all hover:-translate-y-0.5 hover:border-line-strong hover:shadow-pop"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={test.status} />
            <span className="text-[11px] text-faint">{test.stepCount} steps</span>
          </div>
          <div className="w-7" />
        </div>

        <h3 className="mt-3 line-clamp-1 text-[15px] font-semibold tracking-tight text-ink transition-colors group-hover:text-brand">
          {test.title}
        </h3>
        <p className="mt-1 line-clamp-2 min-h-9 text-[13px] leading-relaxed text-muted">
          {test.description || "No description yet."}
        </p>

        <div className="mt-4 flex items-center gap-4 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1">
            <Users className="h-3.5 w-3.5" /> {test.participantCount}
          </span>
          <span className="inline-flex items-center gap-1">
            <BarChart3 className="h-3.5 w-3.5" /> {percent(completion)}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" /> {relativeTime(test.updatedAt)}
          </span>
          <span className="ml-auto truncate text-faint">
            {test.lastResponseAt
              ? `Last reply ${relativeTime(test.lastResponseAt)}`
              : "No replies yet"}
          </span>
        </div>

        {test.participantCount > 0 ? (
          <Progress className="mt-3" value={completion} tone="success" />
        ) : null}
      </Link>

      <div className="absolute right-3 top-3 z-10">
        <Dropdown
          trigger={
            <span className="grid h-7 w-7 place-items-center rounded-md text-muted transition-colors hover:bg-panel-2 hover:text-ink">
              <MoreHorizontal className="h-4 w-4" />
            </span>
          }
          items={[
            {
              label: "Open overview",
              icon: ArrowUpRight,
              onSelect: () => (window.location.href = `/app/tests/${test.id}`),
            },
            {
              label: "Edit tasks",
              icon: PencilRuler,
              onSelect: () => (window.location.href = `/app/tests/${test.id}/build`),
            },
            {
              label: "Share link",
              icon: Copy,
              onSelect: () => (window.location.href = `/app/tests/${test.id}/share`),
            },
            { label: "Duplicate", icon: FlaskConical, onSelect: onDuplicate },
            {
              label: "Delete",
              icon: Trash2,
              danger: true,
              separatorBefore: true,
              onSelect: onDelete,
            },
          ]}
        />
      </div>
    </div>
  );
}

function FirstRun({ onNew }: { onNew: () => void }) {
  const steps = [
    {
      icon: PencilRuler,
      title: "Write tasks",
      text: "Give people realistic goals — not instructions. Add a link to the product you’re testing.",
    },
    {
      icon: Users,
      title: "Share a link",
      text: "No accounts for participants. They consent, share their screen, and get going.",
    },
    {
      icon: Sparkles,
      title: "Find friction",
      text: "Watch recordings, see task success and effort, then generate a report with local AI.",
    },
  ];

  return (
    <Card className="overflow-hidden">
      <div className="relative border-b border-line px-6 py-10 text-center">
        <div className="pointer-events-none absolute inset-0 hero-glow opacity-70" />
        <div className="relative">
          <Badge tone="brand" className="mb-3">
            <FlaskConical className="h-3 w-3" /> Your first study
          </Badge>
          <h2 className="text-xl font-semibold tracking-tight">
            Real feedback, on your own server
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
            Cue records screen, voice and interactions with explicit consent, then turns them into
            task metrics and a shareable report.
          </p>
          <Button variant="primary" size="lg" className="mt-5" onClick={onNew}>
            <Plus className="h-4 w-4" />
            Create your first study
          </Button>
        </div>
      </div>
      <div className="grid divide-y divide-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {steps.map((step, index) => (
          <div key={step.title} className="p-5">
            <div className="flex items-center gap-2">
              <div className="grid h-7 w-7 place-items-center rounded-lg bg-brand-soft text-brand">
                <step.icon className="h-3.5 w-3.5" />
              </div>
              <span className="text-[11px] font-medium uppercase tracking-wider text-faint">
                Step {index + 1}
              </span>
            </div>
            <h3 className="mt-3 text-sm font-semibold">{step.title}</h3>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{step.text}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}
