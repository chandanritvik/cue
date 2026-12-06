import { Link } from "react-router-dom";
import { Logo } from "@/components/Logo";

export function NotFound() {
  return (
    <div className="grid min-h-screen place-items-center bg-canvas px-4">
      <div className="text-center">
        <Logo className="justify-center" markClassName="h-9 w-9" />
        <p className="mt-6 text-[11px] font-medium uppercase tracking-[0.2em] text-faint">404</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">This page doesn’t exist</h1>
        <p className="mt-2 text-sm text-muted">The link may be broken, or the study was removed.</p>
        <Link
          to="/"
          className="mt-6 inline-flex h-9 items-center gap-2 rounded-lg bg-brand px-3.5 text-sm font-medium text-brand-ink shadow-sm transition-colors hover:bg-brand-strong"
        >
          Back to Cue
        </Link>
      </div>
    </div>
  );
}
