import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, Lock, Server, Sparkles } from "lucide-react";
import { Button, Field, Input } from "@/components/ui";
import { AuthLayout } from "@/components/AuthLayout";
import { Splash } from "@/components/Splash";
import { api, errorMessage } from "@/lib/api";
import { useStatus } from "@/lib/queries";

const highlights = [
  { icon: Server, text: "One container, one SQLite file, zero external services." },
  { icon: Lock, text: "Recordings never leave your infrastructure." },
  { icon: Sparkles, text: "Optional AI analysis with a local model via Ollama." },
];

export function Setup() {
  const status = useStatus();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const setup = useMutation({
    mutationFn: () => api("/auth/setup", { method: "POST", body: { name, email, password } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["status"] });
      await queryClient.invalidateQueries({ queryKey: ["config"] });
      navigate("/app", { replace: true });
    },
    onError: (mutationError) => setError(errorMessage(mutationError)),
  });

  if (status.isLoading) return <Splash />;
  if (status.data?.needsSetup === false) {
    return <Navigate to={status.data.user ? "/app" : "/login"} replace />;
  }

  return (
    <AuthLayout
      wide
      title="Set up your Cue instance"
      subtitle="Create the first administrator account. Everything stays on this server."
    >
      <div className="grid gap-6 sm:grid-cols-[1fr_0.9fr]">
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            setError(null);
            setup.mutate();
          }}
        >
          <Field label="Your name" htmlFor="name">
            <Input
              id="name"
              autoComplete="name"
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Alex Researcher"
            />
          </Field>
          <Field label="Email" htmlFor="email">
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@company.com"
            />
          </Field>
          <Field label="Password" htmlFor="password" hint="10+ characters">
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={10}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="At least 10 characters"
            />
          </Field>

          {error ? (
            <p className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-[13px] text-danger">
              {error}
            </p>
          ) : null}

          <Button type="submit" variant="primary" className="w-full" loading={setup.isPending}>
            Create workspace
            <ArrowRight className="h-4 w-4" />
          </Button>

          <p className="text-center text-[11px] leading-relaxed text-faint">
            More teammates can join later from the sign-up page, or you can disable registration
            with <code className="rounded bg-panel-2 px-1 py-0.5">SIGNUP_ENABLED=false</code>.
          </p>
        </form>

        <div className="rounded-xl border border-line bg-panel-2/50 p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-faint">
            Why self-host
          </p>
          <ul className="mt-3 space-y-3">
            {highlights.map((item) => (
              <li key={item.text} className="flex gap-2.5 text-[12.5px] leading-relaxed text-muted">
                <item.icon className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                {item.text}
              </li>
            ))}
          </ul>
          <div className="mt-4 border-t border-line pt-3">
            <p className="flex items-center gap-1.5 text-[11px] text-faint">
              <CheckCircle2 className="h-3.5 w-3.5 text-success" />
              AGPL-3.0 · no telemetry · no paywalls
            </p>
          </div>
        </div>
      </div>
    </AuthLayout>
  );
}
