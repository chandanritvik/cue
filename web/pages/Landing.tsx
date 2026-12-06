import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Code2,
  HeartHandshake,
  LayoutList,
  Lock,
  Mic,
  MousePointerClick,
  Play,
  Server,
  ShieldCheck,
  Sparkles,
  Star,
  Terminal,
  Video,
  Zap,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { Badge, Callout, CopyButton } from "@/components/ui";
import { ThemeToggle } from "@/lib/theme";
import { useConfig, useStatus } from "@/lib/queries";

const FEATURES = [
  {
    icon: ClipboardCheck,
    title: "Task-based studies",
    text: "Write realistic goals, add questions, publish once. No prototype plugin or Figma dependency.",
  },
  {
    icon: Video,
    title: "Consent-first recording",
    text: "Screen, microphone and interaction events, with an explicit consent record for every session.",
  },
  {
    icon: Zap,
    title: "Friction, measured",
    text: "Task success, time on task, single ease scores, dead clicks, rage clicks and tab switches.",
  },
  {
    icon: LayoutList,
    title: "Review without busywork",
    text: "A timeline, notes pinned to the video, transcripts and answers in one review surface.",
  },
  {
    icon: Sparkles,
    title: "Reports that write themselves",
    text: "A shareable metrics report, CSV export and an optional AI summary using your own model.",
  },
  {
    icon: Lock,
    title: "Private by architecture",
    text: "One container, SQLite and a data folder. No analytics, no telemetry, no third-party calls.",
  },
];

const STEPS = [
  {
    title: "Build the study",
    text: "Add tasks, questions and the URL you want people to use. Reorder until the flow feels right.",
  },
  {
    title: "Send one link",
    text: "Participants consent and record in the browser. They never create an account or install anything.",
  },
  {
    title: "Find the friction",
    text: "Watch the moments that matter, compare task metrics and share a report with your team.",
  },
];

const FAQS = [
  {
    q: "Is Cue really free?",
    a: "Yes. The whole product is AGPL-3.0: studies, recordings, reports, AI analysis and team accounts. There is no paid tier, seat limit, response cap or feature flag.",
  },
  {
    q: "Where does participant data go?",
    a: "Into a SQLite database and a recordings folder on the machine you run. Screen and microphone files are streamed chunk-by-chunk to your server. There is no analytics endpoint and no telemetry.",
  },
  {
    q: "Do I need an AI provider?",
    a: "No. Cue is fully functional without AI. If you want summaries and recommendations, point it at a local model served by Ollama, LM Studio, llama.cpp or vLLM through an OpenAI-compatible API.",
  },
  {
    q: "Can I test any website or prototype?",
    a: "Yes. Tasks can open any URL in a new tab while Cue records the screen. Embedded prototypes also work. Websites that block framing are fine because recording happens at the OS/browser level.",
  },
  {
    q: "What about mobile participants?",
    a: "The consent flow, tasks and questions work on mobile. Screen sharing from mobile browsers is limited by the browser itself; desktop Chrome, Edge and Firefox are the most reliable for recordings.",
  },
];

export function Landing() {
  const status = useStatus();
  const config = useConfig();
  const user = status.data?.user;
  const needsSetup = status.data?.needsSetup;

  return (
    <div className="relative min-h-screen overflow-x-clip bg-canvas">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[620px] overflow-hidden">
        <div className="grid-bg absolute inset-0 opacity-50" />
        <div className="hero-glow absolute inset-0" />
      </div>

      <header className="relative z-30">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5" aria-label="Cue home">
            <Logo />
            <Badge tone="outline" className="hidden sm:inline-flex">
              v{config.data?.version ?? "0.1.0"}
            </Badge>
          </Link>

          <nav className="hidden items-center gap-6 text-[13px] text-muted md:flex">
            <a href="#features" className="hover:text-ink">
              Features
            </a>
            <a href="#how" className="hover:text-ink">
              How it works
            </a>
            <a href="#self-host" className="hover:text-ink">
              Self-hosting
            </a>
            <a href="#faq" className="hover:text-ink">
              FAQ
            </a>
            <a
              href="https://github.com/chandanritvik/cue"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 hover:text-ink"
            >
              <Code2 className="h-3.5 w-3.5" /> GitHub
            </a>
          </nav>

          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            {user ? (
              <Link
                to="/app"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-ink px-3 text-[13px] font-medium text-canvas hover:opacity-90"
              >
                Dashboard <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  to={needsSetup ? "/setup" : "/login"}
                  className="hidden h-9 items-center rounded-lg px-3 text-[13px] font-medium text-muted hover:bg-panel-2 hover:text-ink sm:inline-flex"
                >
                  Sign in
                </Link>
                <Link
                  to={needsSetup ? "/setup" : "/signup"}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3.5 text-[13px] font-medium text-brand-ink shadow-sm hover:bg-brand-strong"
                >
                  {needsSetup ? "Set up Cue" : "Get started"}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative z-10 mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 lg:pb-24 lg:pt-16">
        <div className="grid items-center gap-12 lg:grid-cols-[1.05fr_1fr]">
          <div className="animate-in">
            <div className="inline-flex items-center gap-2 rounded-full border border-line bg-panel/70 px-3 py-1 text-[11px] text-muted backdrop-blur">
              <span className="h-1.5 w-1.5 rounded-full bg-success" />
              AGPL-3.0 · self-hosted · no paywalls
            </div>

            <h1 className="mt-5 text-balance text-4xl font-semibold leading-[1.05] tracking-[-0.045em] sm:text-5xl lg:text-[3.6rem]">
              Usability testing
              <br />
              without the <span className="text-gradient">black box.</span>
            </h1>

            <p className="mt-5 max-w-xl text-pretty text-[15px] leading-relaxed text-muted sm:text-base">
              Cue is an open-source alternative to UserTesting and Maze. Create tasks, share a
              public link, record real sessions with consent, and turn them into evidence — on your
              own server.
            </p>

            <div className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <Link
                to={user ? "/app" : needsSetup ? "/setup" : "/signup"}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-[15px] font-medium text-brand-ink shadow-glow transition-colors hover:bg-brand-strong"
              >
                {user
                  ? "Open dashboard"
                  : needsSetup
                    ? "Set up your instance"
                    : "Start testing free"}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#self-host"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-line bg-panel px-5 text-[15px] font-medium shadow-sm transition-colors hover:border-line-strong hover:bg-panel-2"
              >
                <Server className="h-4 w-4" />
                Deploy in one command
              </a>
            </div>

            <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-[11.5px] text-faint">
              {[
                "No participant accounts",
                "No response caps",
                "Optional local AI",
                "One Docker container",
              ].map((item) => (
                <span key={item} className="inline-flex items-center gap-1.5">
                  <Check className="h-3 w-3 text-success" /> {item}
                </span>
              ))}
            </div>
          </div>

          <ProductMock />
        </div>
      </section>

      {/* Feature grid */}
      <section id="features" className="relative z-10 border-t border-line bg-panel/35">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
          <div className="max-w-2xl">
            <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-brand">
              Everything included
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              The whole research loop, not a teaser.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted sm:text-[15px]">
              Most “free” testing tools stop at a response cap or lock reports behind a plan. Cue is
              one codebase you can inspect, run and keep.
            </p>
          </div>

          <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => (
              <div
                key={feature.title}
                className="group rounded-xl border border-line bg-panel p-5 shadow-card transition-all hover:-translate-y-0.5 hover:border-line-strong hover:shadow-pop"
              >
                <div className="grid h-9 w-9 place-items-center rounded-lg bg-brand-soft text-brand">
                  <feature.icon className="h-4 w-4" />
                </div>
                <h3 className="mt-3.5 text-sm font-semibold">{feature.title}</h3>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{feature.text}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <SmallFeature
              icon={Mic}
              text="Think-aloud audio, mixed with the screen into one file."
            />
            <SmallFeature
              icon={MousePointerClick}
              text="Dead clicks and rage clicks flagged per task."
            />
            <SmallFeature icon={Lock} text="Consent timestamp stored with every session." />
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="relative z-10">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-brand">
                How it works
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
                From question to evidence in an afternoon.
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-muted">
              No prototype imports, no participant panel, no scheduling. You bring the people; Cue
              handles the rest.
            </p>
          </div>

          <div className="mt-10 grid gap-3 sm:grid-cols-3">
            {STEPS.map((step, index) => (
              <div key={step.title} className="relative rounded-xl border border-line bg-panel p-5">
                <span className="font-mono text-[11px] text-faint">0{index + 1}</span>
                <h3 className="mt-3 text-base font-semibold tracking-tight">{step.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{step.text}</p>
                {index < STEPS.length - 1 ? (
                  <ArrowRight className="absolute -right-2.5 top-1/2 hidden h-4 w-4 -translate-y-1/2 rounded-full bg-canvas text-faint sm:block" />
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Self hosting */}
      <section id="self-host" className="relative z-10 border-y border-line bg-panel/35">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_1fr] lg:py-20">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-brand">
              Self-hosted by default
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              Your server. Your data. Your rules.
            </h2>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-muted sm:text-[15px]">
              Cue is a single Node process with SQLite and a file directory. No Postgres, no Redis,
              no Supabase, no mandatory SMTP and no third-party storage.
            </p>

            <ul className="mt-6 space-y-3">
              {[
                ["One service", "API and web client ship in the same image."],
                ["Portable data", "Back up one database file plus the recordings folder."],
                ["No outbound calls", "The only network egress is an AI endpoint you configure."],
                ["Real open source", "AGPL-3.0. Fork it, audit it, run it commercially."],
              ].map(([title, text]) => (
                <li key={title} className="flex gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                  <span className="text-[13px] leading-relaxed">
                    <strong className="font-medium text-ink">{title}.</strong>{" "}
                    <span className="text-muted">{text}</span>
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-6 flex flex-wrap gap-2">
              <a
                href="https://github.com/chandanritvik/cue#self-hosting"
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-panel px-3 text-[13px] font-medium shadow-sm hover:bg-panel-2"
              >
                <Code2 className="h-4 w-4" /> Read the guide
              </a>
              <a
                href="https://github.com/chandanritvik/cue"
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-2 rounded-lg px-3 text-[13px] font-medium text-muted hover:bg-panel-2 hover:text-ink"
              >
                <Star className="h-4 w-4" /> Star on GitHub
              </a>
            </div>
          </div>

          <div className="min-w-0">
            <div className="overflow-hidden rounded-xl border border-line bg-[#0d0d12] shadow-pop">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
                </div>
                <span className="flex items-center gap-1.5 font-mono text-[10.5px] text-white/40">
                  <Terminal className="h-3 w-3" /> terminal
                </span>
                <CopyButton
                  value={`git clone https://github.com/chandanritvik/cue.git\ncd cue\ndocker compose up -d`}
                  label="Copy"
                  size="xs"
                  className="border-white/15 bg-white/5 text-white/70 hover:bg-white/10 hover:text-white"
                />
              </div>
              <pre className="overflow-x-auto p-4 font-mono text-[12px] leading-relaxed text-white/80">
                <code>
                  <span className="text-white/35">$</span> git clone
                  https://github.com/chandanritvik/cue.git{"\n"}
                  <span className="text-white/35">$</span> cd cue{"\n"}
                  <span className="text-white/35">$</span> docker compose up -d{"\n\n"}
                  <span className="text-white/35"># → http://localhost:8080</span>
                  {"\n"}
                  <span className="text-white/35">
                    # create the first admin, publish a study, share the link
                  </span>
                </code>
              </pre>
              <div className="flex items-center gap-2 border-t border-white/10 px-4 py-2.5 text-[10.5px] text-white/35">
                <ShieldCheck className="h-3.5 w-3.5" /> No external services required
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <MiniStat icon={Server} label="Runtime" value="1 container" />
              <MiniStat icon={Clock} label="Cold start" value="under 2 min" />
            </div>

            <Callout tone="neutral" icon={Bot} className="mt-3">
              Optional AI: add an Ollama URL in Settings. Example:{" "}
              <code className="rounded bg-panel px-1 py-0.5 text-[11px]">
                http://host.docker.internal:11434
              </code>
            </Callout>
          </div>
        </div>
      </section>

      {/* Open source */}
      <section className="relative z-10">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
          <div className="overflow-hidden rounded-2xl border border-line bg-gradient-to-br from-brand-soft/70 via-panel to-panel p-8 shadow-card sm:p-10">
            <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-xl">
                <Badge tone="brand">
                  <HeartHandshake className="h-3 w-3" /> Built in the open
                </Badge>
                <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
                  Research tooling shouldn’t require a vendor relationship.
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Cue is AGPL-3.0 and developed in public. Use it for free, audit exactly what it
                  records, and contribute the improvements your team needs.
                </p>
                <div className="mt-5 flex flex-wrap gap-2">
                  <a
                    href="https://github.com/chandanritvik/cue"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-ink px-3.5 text-[13px] font-medium text-canvas hover:opacity-90"
                  >
                    <Code2 className="h-4 w-4" /> View the source
                  </a>
                  <Link
                    to="/signup"
                    className="inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-panel px-3.5 text-[13px] font-medium shadow-sm hover:bg-panel-2"
                  >
                    Try this instance <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-center lg:shrink-0">
                {[
                  ["AGPL-3.0", "License"],
                  ["0", "Telemetry events"],
                  ["∞", "Studies & responses"],
                  ["1", "Container"],
                ].map(([value, label]) => (
                  <div key={label} className="rounded-xl border border-line bg-panel/80 px-4 py-3">
                    <p className="text-xl font-semibold tracking-tight">{value}</p>
                    <p className="mt-0.5 text-[10px] uppercase tracking-wider text-faint">
                      {label}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="relative z-10 border-t border-line bg-panel/35">
        <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:py-20">
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-brand">FAQ</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight">Questions researchers ask</h2>
          <div className="mt-7 divide-y divide-line rounded-xl border border-line bg-panel">
            {FAQS.map((faq) => (
              <details key={faq.q} className="group px-5 py-4 open:bg-panel-2/30">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[13.5px] font-medium text-ink">
                  {faq.q}
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-line text-muted transition-transform group-open:rotate-45">
                    <span className="text-sm leading-none">+</span>
                  </span>
                </summary>
                <p className="mt-2.5 text-[13px] leading-relaxed text-muted">{faq.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="relative z-10">
        <div className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6 lg:py-20">
          <div className="mx-auto max-w-xl">
            <Logo className="justify-center" markClassName="h-9 w-9" />
            <h2 className="mt-5 text-3xl font-semibold tracking-tight sm:text-4xl">
              Watch five people use your product.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted sm:text-[15px]">
              You’ll learn more than another week of internal debate. Cue makes the honest version
              easier than the polished one.
            </p>
            <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
              <Link
                to={user ? "/app" : needsSetup ? "/setup" : "/signup"}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-[15px] font-medium text-brand-ink shadow-glow hover:bg-brand-strong"
              >
                {user ? "Open dashboard" : "Start a study"}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="https://github.com/chandanritvik/cue"
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-line bg-panel px-5 text-[15px] font-medium shadow-sm hover:bg-panel-2"
              >
                <Code2 className="h-4 w-4" /> Self-host it
              </a>
            </div>
          </div>
        </div>
      </section>

      <footer className="relative z-10 border-t border-line">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Logo />
            <p className="mt-3 max-w-xs text-[12px] leading-relaxed text-muted">
              Open-source usability testing for teams that want evidence without shipping
              participant data to a vendor.
            </p>
            <p className="mt-3 text-[10.5px] text-faint">
              © {new Date().getFullYear()} Cue contributors · AGPL-3.0
            </p>
          </div>
          <FooterColumn
            title="Product"
            links={[
              ["Features", "#features"],
              ["How it works", "#how"],
              ["Self-hosting", "#self-host"],
              ["Sign in", "/login"],
            ]}
          />
          <FooterColumn
            title="Resources"
            links={[
              ["Documentation", "https://github.com/chandanritvik/cue#readme"],
              [
                "API & architecture",
                "https://github.com/chandanritvik/cue/blob/main/docs/ARCHITECTURE.md",
              ],
              ["Privacy", "https://github.com/chandanritvik/cue/blob/main/docs/PRIVACY.md"],
              ["Security", "https://github.com/chandanritvik/cue/blob/main/SECURITY.md"],
            ]}
          />
          <FooterColumn
            title="Project"
            links={[
              ["GitHub", "https://github.com/chandanritvik/cue"],
              ["License", "https://github.com/chandanritvik/cue/blob/main/LICENSE"],
              ["Contributing", "https://github.com/chandanritvik/cue/blob/main/CONTRIBUTING.md"],
              ["Issues", "https://github.com/chandanritvik/cue/issues"],
            ]}
          />
        </div>
        <div className="border-t border-line px-4 py-4 text-center text-[10px] leading-relaxed text-faint">
          Cue is an independent project. Not affiliated with UserTesting, Maze, or any commercial
          research platform.
        </div>
      </footer>
    </div>
  );
}

function SmallFeature({ icon: Icon, text }: { icon: typeof Mic; text: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-line bg-panel/60 px-4 py-3">
      <Icon className="h-4 w-4 shrink-0 text-brand" />
      <p className="text-[11.5px] leading-relaxed text-muted">{text}</p>
    </div>
  );
}

function MiniStat({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Server;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-line bg-panel p-3">
      <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-faint">
        <Icon className="h-3 w-3" /> {label}
      </p>
      <p className="mt-1 text-sm font-semibold">{value}</p>
    </div>
  );
}

function FooterColumn({ title, links }: { title: string; links: Array<[string, string]> }) {
  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-wider text-faint">{title}</p>
      <ul className="mt-3 space-y-2">
        {links.map(([label, href]) => (
          <li key={label}>
            {href.startsWith("#") ? (
              <a href={href} className="text-[12px] text-muted hover:text-ink">
                {label}
              </a>
            ) : href.startsWith("/") ? (
              <Link to={href} className="text-[12px] text-muted hover:text-ink">
                {label}
              </Link>
            ) : (
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                className="text-[12px] text-muted hover:text-ink"
              >
                {label}
              </a>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ProductMock() {
  return (
    <div className="relative animate-in-slow lg:pl-6">
      <div className="pointer-events-none absolute -inset-8 rounded-[2.5rem] bg-brand/10 blur-3xl" />

      <div className="relative rounded-2xl border border-line bg-panel shadow-glow">
        <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-line-strong" />
            <span className="h-2 w-2 rounded-full bg-line-strong" />
            <span className="h-2 w-2 rounded-full bg-line-strong" />
          </div>
          <span className="text-[10px] text-faint">Session · Chrome on macOS</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-[9px] font-medium text-danger">
            <span className="h-1 w-1 rounded-full bg-danger" /> REC 04:12
          </span>
        </div>

        <div className="relative aspect-[16/10] overflow-hidden bg-[#0c0c11]">
          <div className="absolute inset-0 bg-[radial-gradient(80%_70%_at_60%_20%,#25233a_0%,#0c0c11_70%)]" />

          {/* Fake app window inside the recording */}
          <div className="absolute inset-x-5 top-5 bottom-9 overflow-hidden rounded-lg border border-white/10 bg-[#13131a] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/5 px-3 py-2">
              <div className="flex items-center gap-1.5">
                <div className="h-3.5 w-3.5 rounded bg-brand" />
                <div className="h-2 w-12 rounded bg-white/20" />
              </div>
              <div className="flex gap-1.5">
                <div className="h-2 w-8 rounded bg-white/10" />
                <div className="h-2 w-8 rounded bg-white/10" />
                <div className="h-3.5 w-10 rounded bg-brand/80" />
              </div>
            </div>
            <div className="grid grid-cols-[80px_1fr] gap-3 p-3">
              <div className="space-y-1.5">
                {[28, 20, 24, 18, 22].map((width, index) => (
                  <div key={index} className="h-2 rounded bg-white/10" style={{ width }} />
                ))}
              </div>
              <div className="space-y-2">
                <div className="h-2.5 w-2/3 rounded bg-white/25" />
                <div className="h-2 w-1/2 rounded bg-white/10" />
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {[0, 1, 2].map((index) => (
                    <div
                      key={index}
                      className="rounded-md border border-white/5 bg-white/[0.04] p-2"
                    >
                      <div className="h-1.5 w-8 rounded bg-white/20" />
                      <div className="mt-1.5 h-3 w-6 rounded bg-brand/60" />
                    </div>
                  ))}
                </div>
                <div className="mt-2 rounded-md border border-white/5 bg-white/[0.03] p-2">
                  <div className="h-1.5 w-full rounded bg-white/10" />
                  <div className="mt-1 h-1.5 w-4/5 rounded bg-white/10" />
                  <div className="mt-1 h-1.5 w-2/3 rounded bg-white/5" />
                </div>
              </div>
            </div>
          </div>

          {/* Cursor + ripple */}
          <div className="absolute right-[26%] top-[46%]">
            <span className="absolute -inset-3 rounded-full border border-brand/40" />
            <span className="absolute -inset-6 rounded-full border border-brand/20" />
            <svg viewBox="0 0 24 24" className="relative h-5 w-5 drop-shadow-lg" fill="white">
              <path d="M4 2l16 9.5-7 1.8 4 7.2-3 1.6-4-7.3-4.6 4.4z" />
            </svg>
          </div>

          <div className="absolute bottom-2.5 left-3 right-3">
            <div className="relative h-4 overflow-hidden rounded-full bg-white/10">
              <div className="absolute inset-y-0 left-0 w-[62%] bg-brand/50" />
              {[12, 22, 35, 48, 61, 74, 88].map((left, index) => (
                <span
                  key={left}
                  className={`absolute top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${
                    index === 3 ? "bg-warning" : index === 5 ? "bg-danger" : "bg-white/70"
                  }`}
                  style={{ left: `${left}%` }}
                />
              ))}
              <span className="absolute inset-y-0 left-[59%] w-px bg-white" />
            </div>
          </div>

          <div className="absolute inset-0 grid place-items-center opacity-0 transition-opacity hover:opacity-100">
            <div className="grid h-11 w-11 place-items-center rounded-full bg-white/15 backdrop-blur">
              <Play className="ml-0.5 h-4 w-4 fill-white text-white" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 divide-x divide-line border-t border-line">
          {[
            ["Completion", "86%", "text-success"],
            ["Median task", "42s", "text-ink"],
            ["Friction", "3 signals", "text-warning"],
          ].map(([label, value, tone]) => (
            <div key={label} className="px-3 py-2.5 text-center">
              <p className="text-[9px] uppercase tracking-wider text-faint">{label}</p>
              <p className={`mt-0.5 text-[13px] font-semibold ${tone}`}>{value}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="absolute -left-4 top-[58%] hidden rounded-xl border border-line bg-panel px-3 py-2 shadow-pop sm:block">
        <p className="flex items-center gap-1.5 text-[10px] font-medium text-ink">
          <MousePointerClick className="h-3 w-3 text-warning" /> Dead click
        </p>
        <p className="mt-0.5 text-[9px] text-faint">“Upgrade” button · Task 2</p>
      </div>

      <div className="absolute -right-2 -top-4 hidden rounded-xl border border-line bg-panel px-3 py-2 shadow-pop sm:block">
        <p className="flex items-center gap-1.5 text-[10px] font-medium text-ink">
          <Sparkles className="h-3 w-3 text-brand" /> Local AI
        </p>
        <p className="mt-0.5 text-[9px] text-faint">Summary ready · qwen2.5</p>
      </div>
    </div>
  );
}
