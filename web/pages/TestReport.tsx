import { useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Braces,
  FileDown,
  Link2,
  Printer,
  RefreshCw,
  Share2,
  Sparkles,
  Table2,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import type { AiReportSection } from "@shared/types";
import {
  Badge,
  Button,
  Callout,
  Card,
  CardHeader,
  CopyButton,
  Modal,
  Skeleton,
  Spinner,
} from "@/components/ui";
import { PageContainer } from "@/components/AppShell";
import { ReportView } from "@/components/ReportView";
import { useReport } from "@/lib/queries";
import { api, errorMessage } from "@/lib/api";
import { download, formatDateTime, slugify } from "@/lib/utils";

export function TestReport() {
  const { testId } = useParams();
  const queryClient = useQueryClient();
  const { data, isLoading } = useReport(testId);
  const [showShare, setShowShare] = useState(false);

  const generate = useMutation({
    mutationFn: () => api(`/tests/${testId}/report/ai`, { method: "POST" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["report", testId] });
      toast.success("Analysis generated");
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const share = useMutation({
    mutationFn: () => api<{ url: string }>(`/tests/${testId}/report/share`, { method: "POST" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["report", testId] });
      toast.success("Public report link created");
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const revoke = useMutation({
    mutationFn: () => api(`/tests/${testId}/report/share`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["report", testId] });
      toast.success("Public report link revoked");
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (isLoading || !data) {
    return (
      <PageContainer>
        <div className="grid gap-3 sm:grid-cols-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
        <Skeleton className="mt-4 h-72" />
      </PageContainer>
    );
  }

  const { report, ai, aiConfigured, shareUrl } = data;
  const slug = slugify(data.test.title) || "study";

  return (
    <PageContainer>
      <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Usability report</h2>
          <p className="text-xs text-muted">
            Computed {formatDateTime(report.generatedAt)} · {report.totals.participants} session
            {report.totals.participants === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" /> Print / PDF
          </Button>
          <a
            href={`/api/tests/${testId}/export.csv`}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 text-[13px] font-medium shadow-sm hover:bg-panel-2"
          >
            <FileDown className="h-3.5 w-3.5" /> Sessions CSV
          </a>
          <a
            href={`/api/tests/${testId}/export.csv?type=tasks`}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 text-[13px] font-medium shadow-sm hover:bg-panel-2"
          >
            <Table2 className="h-3.5 w-3.5" /> Tasks CSV
          </a>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              download(`cue-${slug}-report.json`, JSON.stringify({ report, ai }, null, 2))
            }
          >
            <Braces className="h-3.5 w-3.5" /> JSON
          </Button>
          <Button size="sm" variant="primary" onClick={() => setShowShare(true)}>
            <Share2 className="h-3.5 w-3.5" /> Share report
          </Button>
        </div>
      </div>

      <ReportView report={report} />

      <Card className="no-print mt-4 overflow-hidden">
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              AI analysis
              <Badge tone="brand">
                <Sparkles className="h-3 w-3" /> Optional
              </Badge>
            </span>
          }
          description={
            ai
              ? `Generated with ${ai.model} on ${formatDateTime(ai.createdAt)}`
              : "Send the metrics, answers, notes and transcripts to your own model."
          }
          icon={Wand2}
          action={
            aiConfigured ? (
              <Button
                size="sm"
                variant={ai ? "secondary" : "primary"}
                loading={generate.isPending}
                onClick={() => generate.mutate()}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {ai ? "Regenerate" : "Generate analysis"}
              </Button>
            ) : null
          }
        />

        {generate.isPending ? (
          <div className="flex items-center gap-3 px-5 py-10 text-sm text-muted">
            <Spinner /> Your model is reading the sessions…
          </div>
        ) : !aiConfigured ? (
          <div className="p-5">
            <Callout tone="neutral" icon={Sparkles}>
              AI analysis is off. Cue works fully without it. To enable it, run a local model with
              Ollama, LM Studio or vLLM and add its OpenAI-compatible URL in{" "}
              <a href="/app/settings" className="font-medium text-brand hover:underline">
                Settings
              </a>
              . No data leaves your infrastructure.
            </Callout>
          </div>
        ) : ai ? (
          <AiReportContent content={ai.content} />
        ) : (
          <div className="p-5">
            <p className="text-sm leading-relaxed text-muted">
              Generate a grounded summary of themes, friction and next steps from the data collected
              so far. The model is instructed to use only this study’s evidence.
            </p>
          </div>
        )}
      </Card>

      <Modal
        open={showShare}
        onOpenChange={setShowShare}
        title="Share this report"
        description="Anyone with the link can read the metrics and question results. Recordings and participant identities stay private."
        footer={<Button onClick={() => setShowShare(false)}>Done</Button>}
      >
        <div className="space-y-3">
          {shareUrl ? (
            <>
              <div className="flex gap-2">
                <input
                  readOnly
                  value={shareUrl}
                  className="h-9 w-full rounded-lg border border-line bg-panel px-3 font-mono text-[11px]"
                  onFocus={(event) => event.currentTarget.select()}
                />
                <CopyButton value={shareUrl} />
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => window.open(shareUrl, "_blank")}
                  className="flex-1"
                >
                  <Link2 className="h-3.5 w-3.5" /> Open
                </Button>
                <Button
                  size="sm"
                  variant="danger-ghost"
                  loading={revoke.isPending}
                  onClick={() => revoke.mutate()}
                >
                  Revoke link
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm leading-relaxed text-muted">
                Create a read-only link to this report. It updates automatically as new sessions
                arrive. Revoke it at any time.
              </p>
              <Button variant="primary" loading={share.isPending} onClick={() => share.mutate()}>
                <Share2 className="h-4 w-4" /> Create public link
              </Button>
            </>
          )}
        </div>
      </Modal>
    </PageContainer>
  );
}

function AiReportContent({ content }: { content: AiReportSection }) {
  const severityTone = (severity: string) =>
    severity === "high" ? "danger" : severity === "medium" ? "warning" : "neutral";

  return (
    <div className="space-y-5 p-5">
      <div>
        <h3 className="text-base font-semibold tracking-tight text-ink">{content.headline}</h3>
        <p className="mt-1.5 whitespace-pre-wrap text-[13px] leading-relaxed text-muted">
          {content.summary}
        </p>
      </div>

      {content.themes.length > 0 ? (
        <div>
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">Themes</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {content.themes.map((theme, index) => (
              <div key={index} className="rounded-xl border border-line bg-panel-2/40 p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[13px] font-medium text-ink">{theme.title}</p>
                  <Badge tone={severityTone(theme.severity) as "danger" | "warning" | "neutral"}>
                    {theme.severity}
                  </Badge>
                </div>
                <p className="mt-1 text-[12px] leading-relaxed text-muted">{theme.detail}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {content.recommendations.length > 0 ? (
        <div>
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">
            Recommendations
          </p>
          <ol className="space-y-2">
            {content.recommendations.map((recommendation, index) => (
              <li key={index} className="flex gap-3 rounded-xl border border-line p-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-brand-soft text-[11px] font-semibold text-brand">
                  {index + 1}
                </span>
                <div>
                  <p className="text-[13px] font-medium text-ink">{recommendation.title}</p>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
                    {recommendation.detail}
                  </p>
                </div>
                <Badge
                  tone={severityTone(recommendation.priority) as "danger" | "warning" | "neutral"}
                  className="ml-auto self-start"
                >
                  {recommendation.priority}
                </Badge>
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      {content.quotes.length > 0 ? (
        <div>
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">
            Evidence
          </p>
          <ul className="space-y-2">
            {content.quotes.map((quote, index) => (
              <li key={index} className="border-l-2 border-brand/40 pl-3">
                <p className="text-[12.5px] italic leading-relaxed text-ink">“{quote.text}”</p>
                {quote.context ? (
                  <p className="mt-0.5 text-[10.5px] text-faint">{quote.context}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className="border-t border-line pt-3 text-[10.5px] leading-relaxed text-faint">
        Generated by a language model from this study’s data. Verify claims before sharing
        decisions. You can regenerate with a different local model at any time.
      </p>
    </div>
  );
}
