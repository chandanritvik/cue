import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Circle,
  CircleHelp,
  Clock,
  Link2,
  MousePointerClick,
  Play,
  Radio,
  Users,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import { Badge, Button, Card, CardHeader, CopyButton, Skeleton, Stat } from "@/components/ui";
import { PageContainer } from "@/components/AppShell";
import { useReport, useSessions, useTest } from "@/lib/queries";
import { api, errorMessage } from "@/lib/api";
import { formatDate, formatDuration, percent, relativeTime, sessionLabel } from "@/lib/utils";

export function TestOverview() {
  const { testId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data, isLoading } = useTest(testId);
  const sessions = useSessions(testId, "all");
  const reportQuery = useReport(testId);

  const publish = useMutation({
    mutationFn: () => api(`/tests/${testId}`, { method: "PATCH", body: { status: "live" } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["test", testId] });
      queryClient.invalidateQueries({ queryKey: ["tests"] });
      toast.success("Study published — the link is live");
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (isLoading) {
    return (
      <PageContainer>
        <div className="grid gap-3 sm:grid-cols-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
        <Skeleton className="mt-4 h-64" />
      </PageContainer>
    );
  }

  if (!data) return null;
  const test = data.test;
  const report = reportQuery.data?.report;
  const recent = sessions.data?.sessions.slice(0, 4) ?? [];
  const publicUrl = `${window.location.origin}/t/${test.publicToken}`;
  const taskCount = test.steps.filter((step) => step.kind === "task").length;
  const questionCount = test.steps.filter((step) => step.kind === "question").length;

  const nextAction =
    test.status === "draft"
      ? {
          title: "Publish the study",
          text: "Your link stays private until the study is live. Preview it first if you like.",
          action: (
            <Button
              variant="primary"
              size="sm"
              loading={publish.isPending}
              onClick={() => publish.mutate()}
            >
              <Play className="h-3.5 w-3.5" /> Publish
            </Button>
          ),
        }
      : (report?.totals.participants ?? 0) === 0
        ? {
            title: "Share your testing link",
            text: "Participants need no account. Send the link to 5 people to start seeing patterns.",
            action: (
              <Button
                variant="primary"
                size="sm"
                onClick={() => navigate(`/app/tests/${test.id}/share`)}
              >
                <Link2 className="h-3.5 w-3.5" /> Get link
              </Button>
            ),
          }
        : {
            title: "Review a session",
            text: "Watch where people hesitated, then annotate the moments that matter.",
            action: recent[0] ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => navigate(`/app/sessions/${recent[0]!.participant.id}`)}
              >
                <Radio className="h-3.5 w-3.5" /> Watch
              </Button>
            ) : null,
          };

  return (
    <PageContainer>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Sessions"
          value={report?.totals.participants ?? 0}
          hint={`${report?.totals.completed ?? 0} completed`}
          icon={Users}
          tone="brand"
        />
        <Stat
          label="Task completion"
          value={percent(report?.totals.completionRate ?? 0)}
          hint={report ? `${report.steps.length} tasks measured` : "No data yet"}
          icon={BarChart3}
          tone="success"
        />
        <Stat
          label="Median session"
          value={formatDuration(report?.totals.medianDurationMs ?? null)}
          hint="Start to finish"
          icon={Clock}
        />
        <Stat
          label="Recordings"
          value={report?.totals.recordings ?? 0}
          hint="Ready to watch"
          icon={Video}
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <Card className="flex flex-col gap-4 border-brand/25 bg-gradient-to-br from-brand-soft/70 to-panel p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-brand">
                Next step
              </p>
              <h2 className="mt-1 text-lg font-semibold tracking-tight">{nextAction.title}</h2>
              <p className="mt-1 max-w-md text-sm leading-relaxed text-muted">{nextAction.text}</p>
            </div>
            <div className="shrink-0">{nextAction.action}</div>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader
              title="Recent sessions"
              description={sessions.data ? `${sessions.data.total} total` : undefined}
              action={
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => navigate(`/app/tests/${test.id}/sessions`)}
                >
                  View all <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              }
            />
            {recent.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-sm font-medium">No sessions yet</p>
                <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
                  {test.status === "live"
                    ? "Open the testing link yourself to check the flow, or share it with your first participant."
                    : "Publish the study, then share the link to start collecting sessions."}
                </p>
                <div className="mt-4 flex justify-center gap-2">
                  <CopyButton value={publicUrl} label="Copy testing link" />
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      window.open(
                        `${publicUrl}${test.status === "live" ? "" : "?preview=1"}`,
                        "_blank",
                      )
                    }
                  >
                    Open test
                  </Button>
                </div>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {recent.map((item) => {
                  const participant = item.participant;
                  return (
                    <li key={participant.id}>
                      <Link
                        to={`/app/sessions/${participant.id}`}
                        className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-panel-2/60"
                      >
                        <div className="grid h-8 w-8 place-items-center rounded-lg bg-panel-2 text-muted">
                          <Radio className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-[13px] font-medium">
                              {sessionLabel(participant)}
                            </p>
                            {participant.recordingStatus === "ready" ? (
                              <Badge tone="success">Video</Badge>
                            ) : null}
                          </div>
                          <p className="truncate text-[11px] text-faint">
                            {relativeTime(participant.createdAt)} ·{" "}
                            {formatDuration(participant.durationMs)}
                          </p>
                        </div>
                        <div className="hidden text-right sm:block">
                          <p className="text-[12px] font-medium">
                            {item.tasksCompleted}/{item.taskTotal} tasks
                          </p>
                          <p className="text-[11px] text-faint">
                            {item.averageEase ? `Ease ${item.averageEase}/7` : participant.status}
                          </p>
                        </div>
                        <ArrowRight className="h-4 w-4 shrink-0 text-faint" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card className="overflow-hidden">
            <CardHeader
              title="Study flow"
              description={`${taskCount} tasks · ${questionCount} questions`}
              action={
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => navigate(`/app/tests/${test.id}/build`)}
                >
                  Edit <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              }
            />
            <ol className="divide-y divide-line">
              {test.steps.map((step, index) => (
                <li key={step.id} className="flex items-center gap-3 px-5 py-2.5">
                  <span className="w-4 text-center text-[11px] font-medium text-faint">
                    {index + 1}
                  </span>
                  {step.kind === "task" ? (
                    <MousePointerClick className="h-3.5 w-3.5 shrink-0 text-brand" />
                  ) : (
                    <CircleHelp className="h-3.5 w-3.5 shrink-0 text-muted" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px]">{step.title}</p>
                    {step.kind === "task" && step.url ? (
                      <p className="truncate text-[11px] text-faint">{step.url}</p>
                    ) : null}
                  </div>
                  <Badge tone={step.kind === "task" ? "brand" : "neutral"}>
                    {step.kind === "task" ? "Task" : "Question"}
                  </Badge>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-4">
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-faint">
              Readiness
            </p>
            <ul className="mt-3 space-y-2.5">
              <CheckRow
                done={test.steps.some((step) => step.kind === "task")}
                label="At least one task"
              />
              <CheckRow done={test.steps.length > 0} label="Study has steps" />
              <CheckRow done={test.status === "live"} label="Published" />
              <CheckRow done={(report?.totals.participants ?? 0) > 0} label="First response" />
              <CheckRow done={(report?.totals.recordings ?? 0) > 0} label="Recording captured" />
              <CheckRow done={Boolean(reportQuery.data?.ai)} label="AI analysis generated" />
            </ul>
          </Card>

          <Card className="p-4">
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-faint">
              Testing link
            </p>
            <p className="mt-2 break-all rounded-lg bg-panel-2 px-2.5 py-2 font-mono text-[11px] text-muted">
              {publicUrl}
            </p>
            <div className="mt-2 flex gap-2">
              <CopyButton value={publicUrl} className="flex-1" />
              <Button
                size="sm"
                variant="secondary"
                onClick={() => window.open(`${publicUrl}?preview=1`, "_blank")}
              >
                Open
              </Button>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-faint">
              Created {formatDate(test.createdAt)}. Preview mode is visible only to you.
            </p>
          </Card>

          <Card className="p-4">
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-faint">
              Privacy
            </p>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              Screen and microphone recordings are uploaded with consent and stored in this server’s
              data volume. Nothing is sent to a third party unless you configure an AI endpoint
              yourself.
            </p>
          </Card>
        </div>
      </div>
    </PageContainer>
  );
}

function CheckRow({ done, label }: { done: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2 text-[12.5px]">
      {done ? (
        <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
      ) : (
        <Circle className="h-4 w-4 shrink-0 text-faint" />
      )}
      <span className={done ? "text-ink" : "text-muted"}>{label}</span>
    </li>
  );
}
