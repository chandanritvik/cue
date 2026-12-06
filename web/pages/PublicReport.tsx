import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { Printer, ShieldCheck } from "lucide-react";
import type { ComputedReport } from "@shared/types";
import { Logo } from "@/components/Logo";
import { Button, Card, Spinner } from "@/components/ui";
import { ReportView } from "@/components/ReportView";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/utils";

interface PublicReportResponse {
  test: { title: string; description: string; createdAt: string };
  report: ComputedReport;
}

export function PublicReport() {
  const { token } = useParams();
  const { data, isLoading, error } = useQuery({
    queryKey: ["public-report", token],
    queryFn: () => api<PublicReportResponse>(`/public/reports/${token}`),
    retry: false,
  });

  if (isLoading) {
    return (
      <div className="grid min-h-screen place-items-center bg-canvas">
        <Spinner />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="grid min-h-screen place-items-center bg-canvas px-4">
        <Card className="max-w-md p-8 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-panel-2 text-muted">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <h1 className="mt-4 text-lg font-semibold">Report not available</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            This link may have been revoked. Ask the researcher for a new one.
          </p>
          <Link to="/" className="mt-4 inline-block text-sm font-medium text-brand hover:underline">
            Go to Cue
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas">
      <header className="border-b border-line bg-panel/60">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <Logo compact markClassName="h-6 w-6" />
            <span className="text-[12px] text-muted">Usability report</span>
          </div>
          <Button size="sm" variant="secondary" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" /> Print / PDF
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="mb-6">
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-brand">
            Shared research report
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight sm:text-3xl">
            {data.test.title}
          </h1>
          {data.test.description ? (
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">
              {data.test.description}
            </p>
          ) : null}
          <p className="mt-2 text-[11px] text-faint">
            Study created {formatDate(data.test.createdAt)} · Report generated{" "}
            {formatDate(data.report.generatedAt)}
          </p>
        </div>

        <ReportView report={data.report} />

        <div className="mt-8 flex flex-col items-center justify-between gap-3 border-t border-line pt-5 text-[11px] text-faint sm:flex-row">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" /> Shared from a self-hosted Cue instance. No
            participant recordings are included.
          </span>
          <Link to="/" className="font-medium text-brand hover:underline">
            Cue — open-source usability testing
          </Link>
        </div>
      </main>
    </div>
  );
}
