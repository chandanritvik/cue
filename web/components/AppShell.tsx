import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  ExternalLink,
  Code2,
  LayoutGrid,
  LogOut,
  Menu,
  Plus,
  Settings,
} from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/Logo";
import { Avatar, Button, Dropdown } from "@/components/ui";
import { ThemeToggle } from "@/lib/theme";
import { api, errorMessage } from "@/lib/api";
import { useConfig, useStatus } from "@/lib/queries";
import { cn } from "@/lib/utils";

function SidebarLink({
  to,
  label,
  icon: Icon,
  end,
  onNavigate,
  trailing,
}: {
  to: string;
  label: string;
  icon: typeof LayoutGrid;
  end?: boolean;
  onNavigate?: () => void;
  trailing?: React.ReactNode;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          "group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors",
          isActive ? "bg-panel-2 text-ink" : "text-muted hover:bg-panel-2/70 hover:text-ink",
        )
      }
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="flex-1">{label}</span>
      {trailing}
    </NavLink>
  );
}

export function AppShell() {
  const status = useStatus();
  const config = useConfig();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const logout = useMutation({
    mutationFn: () => api("/auth/logout", { method: "POST" }),
    onSuccess: () => {
      queryClient.clear();
      navigate("/login", { replace: true });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const user = status.data?.user;
  const workspace = config.data?.workspaceName ?? "Cue";

  const navItems = (
    <>
      <SidebarLink to="/app" label="Studies" icon={LayoutGrid} end />
      <SidebarLink to="/app/settings" label="Settings" icon={Settings} />
    </>
  );

  const footer = (
    <div className="space-y-3">
      <div className="rounded-xl border border-line bg-panel-2/60 p-3">
        <p className="text-[11px] font-medium uppercase tracking-wider text-faint">Workspace</p>
        <p className="mt-0.5 truncate text-[13px] font-medium text-ink">{workspace}</p>
        <p className="mt-0.5 text-[11px] text-faint">
          v{config.data?.version ?? "0.1.0"} · AGPL-3.0
        </p>
      </div>
      <div className="flex items-center gap-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 py-1">
          <Avatar name={user?.name ?? "You"} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-medium text-ink">{user?.name ?? "Account"}</p>
            <p className="truncate text-[11px] text-faint">{user?.email}</p>
          </div>
        </div>
        <ThemeToggle />
        <Dropdown
          trigger={
            <span className="grid h-8 w-8 place-items-center rounded-lg hover:bg-panel-2">
              <Menu className="h-4 w-4" />
            </span>
          }
          items={[
            { label: "Settings", icon: Settings, onSelect: () => navigate("/app/settings") },
            {
              label: "Documentation",
              icon: BookOpen,
              onSelect: () => window.open("https://github.com/chandanritvik/cue#readme", "_blank"),
            },
            {
              label: "Source code",
              icon: Code2,
              onSelect: () => window.open("https://github.com/chandanritvik/cue", "_blank"),
            },
            {
              label: "Sign out",
              icon: LogOut,
              danger: true,
              separatorBefore: true,
              onSelect: () => logout.mutate(),
            },
          ]}
        />
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-canvas lg:flex">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-line bg-panel px-3 py-4 lg:flex">
        <div className="px-2 pb-5">
          <Link to="/app" className="inline-flex items-center">
            <Logo />
          </Link>
        </div>

        <Button
          variant="primary"
          className="mb-5 w-full justify-start"
          onClick={() => navigate("/app?new=1")}
        >
          <Plus className="h-4 w-4" />
          New study
        </Button>

        <nav className="flex-1 space-y-0.5">{navItems}</nav>

        <div className="mb-4">
          <a
            href="https://github.com/chandanritvik/cue#self-hosting"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-muted transition-colors hover:bg-panel-2/70 hover:text-ink"
          >
            <ExternalLink className="h-4 w-4" />
            Self-hosting guide
          </a>
        </div>

        {footer}
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-canvas/85 px-4 py-2.5 backdrop-blur-xl lg:hidden">
        <Link to="/app" aria-label="Cue home">
          <Logo />
        </Link>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Dropdown
            trigger={
              <span className="grid h-9 w-9 place-items-center rounded-lg border border-line bg-panel">
                <Menu className="h-4 w-4" />
              </span>
            }
            align="end"
            items={[
              { label: "Studies", icon: LayoutGrid, onSelect: () => navigate("/app") },
              { label: "New study", icon: Plus, onSelect: () => navigate("/app?new=1") },
              { label: "Settings", icon: Settings, onSelect: () => navigate("/app/settings") },
              {
                label: "Sign out",
                icon: LogOut,
                danger: true,
                separatorBefore: true,
                onSelect: () => logout.mutate(),
              },
            ]}
          />
        </div>
      </header>

      <main className="min-w-0 flex-1 lg:pl-[248px]">
        <div key={location.pathname} className="animate-in">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

export function PageContainer({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-8", className)}>
      {children}
    </div>
  );
}

export function PageHeading({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  eyebrow?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        {eyebrow ? <div className="mb-1.5">{eyebrow}</div> : null}
        <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">{title}</h1>
        {description ? (
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
