import { Link } from "react-router-dom";
import { Logo } from "./Logo";
import { Card } from "./ui";

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
  wide,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="relative flex min-h-screen flex-col bg-canvas">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="grid-bg absolute inset-0 opacity-60" />
        <div className="hero-glow absolute inset-x-0 top-0 h-[420px]" />
      </div>

      <header className="relative z-10 flex items-center justify-between px-5 py-4 sm:px-8">
        <Link to="/" aria-label="Cue home">
          <Logo />
        </Link>
        <a
          href="https://github.com/chandanritvik/cue"
          target="_blank"
          rel="noreferrer"
          className="text-xs text-muted hover:text-ink"
        >
          Open source · AGPL-3.0
        </a>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-10">
        <div className={wide ? "w-full max-w-lg" : "w-full max-w-sm"}>
          <div className="mb-6 text-center">
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            {subtitle ? <p className="mt-1.5 text-sm text-muted">{subtitle}</p> : null}
          </div>
          <Card className="p-6">{children}</Card>
          {footer ? <div className="mt-5">{footer}</div> : null}
        </div>
      </main>

      <footer className="relative z-10 pb-6 text-center text-[11px] text-faint">
        Cue is free, open-source usability testing. Your data stays on your server.
      </footer>
    </div>
  );
}
