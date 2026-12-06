import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Clock, MoreHorizontal, Radio, Trash2, Users, Video, Zap } from "lucide-react";
import { toast } from "sonner";
import type { Participant } from "@shared/types";
import {
  Badge,
  Button,
  Card,
  Dropdown,
  EmptyState,
  Modal,
  Skeleton,
  StatusBadge,
} from "@/components/ui";
import { PageContainer } from "@/components/AppShell";
import { useSessions, useTest } from "@/lib/queries";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime, formatDuration, sessionLabel } from "@/lib/utils";

type Filter = "all" | "completed" | "active";

export function TestSessions() {
  const { testId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>("all");
  const { data, isLoading } = useSessions(testId, filter);
  const test = useTest(testId).data?.test;
  const [deleting, setDeleting] = useState<Participant | null>(null);

  const remove = useMutation({
    mutationFn: (id: string) => api(`/sessions/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sessions", testId] });
      queryClient.invalidateQueries({ queryKey: ["report", testId] });
      queryClient.invalidateQueries({ queryKey: ["test", testId] });
      setDeleting(null);
      toast.success("Session deleted");
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const sessions = data?.sessions ?? [];

  return (
    <PageContainer>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          {(["all", "completed", "active"] as Filter[]).map((value) => (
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
              {value === "active" ? "In progress" : value}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted">
          {data ? `${data.total} session${data.total === 1 ? "" : "s"}` : "Loading…"}
        </p>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : sessions.length === 0 ? (
        <Card>
          <EmptyState
            icon={Users}
            title="No sessions yet"
            description={
              test?.status === "live"
                ? "Share the testing link to start collecting responses. Recordings appear here within seconds of a session ending."
                : "Publish the study and share its link to collect your first session."
            }
            action={
              <div className="flex gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => navigate(`/app/tests/${testId}/share`)}
                >
                  Get the link
                </Button>
                <Button size="sm" onClick={() => navigate(`/app/tests/${testId}/build`)}>
                  Edit tasks
                </Button>
              </div>
            }
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden grid-cols-[minmax(0,1.5fr)_repeat(4,80px)_40px] items-center gap-2 border-b border-line bg-panel-2/50 px-4 py-2 text-[10px] font-medium uppercase tracking-wider text-faint sm:grid">
            <span>Session</span>
            <span className="text-center">Tasks</span>
            <span className="text-center">Duration</span>
            <span className="text-center">Ease</span>
            <span className="text-center">Friction</span>
            <span />
          </div>
          <ul className="divide-y divide-line">
            {sessions.map((item) => {
              const participant = item.participant;
              return (
                <li key={participant.id} className="group relative">
                  <Link
                    to={`/app/sessions/${participant.id}`}
                    className="grid grid-cols-[1fr_auto] items-center gap-3 px-4 py-3 transition-colors hover:bg-panel-2/60 sm:grid-cols-[minmax(0,1.5fr)_repeat(4,80px)_40px]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-panel-2 text-muted">
                        <Radio className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-[13px] font-medium">
                            {sessionLabel(participant)}
                          </p>
                          <StatusBadge status={participant.status} />
                          {participant.recordingStatus === "ready" ? (
                            <Badge tone="neutral" className="hidden sm:inline-flex">
                              <Video className="h-3 w-3" /> Video
                            </Badge>
                          ) : null}
                        </div>
                        <p className="truncate text-[11px] text-faint">
                          {formatDateTime(participant.createdAt)} ·{" "}
                          {participant.browser ?? "Unknown"}{" "}
                          {participant.os ? `on ${participant.os}` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="hidden text-center text-[12px] sm:block">
                      {item.tasksCompleted}/{item.taskTotal}
                    </div>
                    <div className="hidden items-center justify-center gap-1 text-center text-[12px] text-muted sm:flex">
                      <Clock className="h-3 w-3" /> {formatDuration(participant.durationMs)}
                    </div>
                    <div className="hidden text-center text-[12px] text-muted sm:block">
                      {item.averageEase ? `${item.averageEase}/7` : "—"}
                    </div>
                    <div className="hidden text-center sm:block">
                      {item.frictionCount > 0 ? (
                        <span className="inline-flex items-center gap-1 text-[12px] text-warning">
                          <Zap className="h-3 w-3" /> {item.frictionCount}
                        </span>
                      ) : (
                        <span className="text-[12px] text-faint">0</span>
                      )}
                    </div>
                    <div className="flex items-center justify-end">
                      <ArrowRight className="h-4 w-4 text-faint transition-transform group-hover:translate-x-0.5" />
                    </div>
                  </Link>
                  <div className="absolute right-12 top-1/2 z-10 -translate-y-1/2 sm:right-14">
                    <Dropdown
                      trigger={
                        <span className="grid h-7 w-7 place-items-center rounded-md text-faint hover:bg-panel-2 hover:text-ink">
                          <MoreHorizontal className="h-4 w-4" />
                        </span>
                      }
                      items={[
                        {
                          label: "Open session",
                          icon: ArrowRight,
                          onSelect: () => navigate(`/app/sessions/${participant.id}`),
                        },
                        {
                          label: "Delete session",
                          icon: Trash2,
                          danger: true,
                          separatorBefore: true,
                          onSelect: () => setDeleting(participant),
                        },
                      ]}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {data && data.total > sessions.length ? (
        <p className="mt-3 text-[11px] text-faint">
          Showing the latest {sessions.length} of {data.total} sessions. Export the CSV for the full
          set.
        </p>
      ) : null}

      {sessions.some((item) => item.participant.status === "active") ? (
        <p className="mt-3 text-[11px] text-faint">
          “In progress” sessions are still open. They can be resumed by the participant for 24
          hours.
        </p>
      ) : null}

      <Modal
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this session?"
        description="The recording, events, answers and notes will be permanently removed."
        footer={
          <>
            <Button onClick={() => setDeleting(null)}>Cancel</Button>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() => deleting && remove.mutate(deleting.id)}
            >
              Delete session
            </Button>
          </>
        }
      />
    </PageContainer>
  );
}
