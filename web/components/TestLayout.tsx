import { Link, NavLink, Outlet, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  BarChart3,
  ExternalLink,
  LayoutList,
  Link2,
  ListChecks,
  Play,
  Radio,
} from "lucide-react";
import { toast } from "sonner";
import { Badge, Button, CopyButton, Skeleton, StatusBadge } from "@/components/ui";
import { useTest } from "@/lib/queries";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/utils";
import { PageContainer } from "./AppShell";

const tabs = [
  { to: "overview", label: "Overview", icon: LayoutList, end: true },
  { to: "build", label: "Build", icon: ListChecks },
  { to: "sessions", label: "Sessions", icon: Radio },
  { to: "report", label: "Report", icon: BarChart3 },
  { to: "share", label: "Share", icon: Link2 },
];

export function TestLayout() {
  const { testId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useTest(testId);

  const setStatus = useMutation({
    mutationFn: (status: "live" | "draft" | "closed") =>
      api(`/tests/${testId}`, { method: "PATCH", body: { status } }),
    onSuccess: (_data, status) => {
      queryClient.invalidateQueries({ queryKey: ["test", testId] });
      queryClient.invalidateQueries({ queryKey: ["tests"] });
      toast.success(
        status === "live"
          ? "Study published"
          : status === "closed"
            ? "Study closed"
            : "Moved to draft",
      );
    },
    onError: (mutationError) => toast.error(errorMessage(mutationError)),
  });

  if (isLoading) {
    return (
      <PageContainer>
        <Skeleton className="mb-3 h-5 w-24" />
        <Skeleton className="mb-6 h-8 w-72" />
        <Skeleton className="h-64 w-full" />
      </PageContainer>
    );
  }

  if (error || !data) {
    return (
      <PageContainer>
        <div className="rounded-xl border border-line bg-panel p-8 text-center">
          <h2 className="text-sm font-semibold">Study not found</h2>
          <p className="mt-1 text-sm text-muted">
            It may have been deleted, or you may not have access.
          </p>
          <Button className="mt-4" onClick={() => navigate("/app")}>
            Back to studies
          </Button>
        </div>
      </PageContainer>
    );
  }

  const test = data.test;
  const publicUrl = `${window.location.origin}/t/${test.publicToken}`;
  const previewUrl = `${publicUrl}?preview=1`;

  return (
    <div>
      <div className="border-b border-line bg-panel/60">
        <PageContainer className="!py-4">
          <div className="flex items-center gap-2 text-xs text-muted">
            <Link to="/app" className="inline-flex items-center gap-1 hover:text-ink">
              <ArrowLeft className="h-3.5 w-3.5" />
              Studies
            </Link>
            <span className="text-faint">/</span>
            <span className="truncate text-ink">{test.title}</span>
          </div>

          <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-2.5">
              <h1 className="truncate text-lg font-semibold tracking-tight text-ink">
                {test.title}
              </h1>
              <StatusBadge status={test.status} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <CopyButton value={publicUrl} label="Copy link" />
              <Button
                size="sm"
                variant="secondary"
                onClick={() => window.open(previewUrl, "_blank", "noopener")}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Preview
              </Button>
              {test.status === "live" ? (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={setStatus.isPending}
                  onClick={() => setStatus.mutate("closed")}
                >
                  Close study
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="primary"
                  loading={setStatus.isPending}
                  onClick={() => setStatus.mutate("live")}
                >
                  <Play className="h-3.5 w-3.5" />
                  Publish
                </Button>
              )}
            </div>
          </div>

          <div className="mt-4 flex items-center gap-1 overflow-x-auto pb-0.5">
            {tabs.map((tab) => (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                className={({ isActive }) =>
                  cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors",
                    isActive
                      ? "bg-panel text-ink shadow-sm ring-1 ring-line"
                      : "text-muted hover:bg-panel-2 hover:text-ink",
                  )
                }
              >
                <tab.icon className="h-3.5 w-3.5" />
                {tab.label}
                {tab.to === "sessions" && test.steps.length > 0 ? null : null}
                {tab.to === "build" ? (
                  <Badge className="ml-0.5 !px-1.5 !text-[10px]">{test.steps.length}</Badge>
                ) : null}
              </NavLink>
            ))}
          </div>
        </PageContainer>
      </div>

      <div key={window.location.pathname}>
        <Outlet />
      </div>
    </div>
  );
}
