import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { Button, Field, Input } from "@/components/ui";
import { AuthLayout } from "@/components/AuthLayout";
import { Splash } from "@/components/Splash";
import { api, errorMessage } from "@/lib/api";
import { useStatus } from "@/lib/queries";

export function Signup() {
  const status = useStatus();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const signup = useMutation({
    mutationFn: () => api("/auth/register", { method: "POST", body: { name, email, password } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["status"] });
      navigate("/app", { replace: true });
    },
    onError: (mutationError) => setError(errorMessage(mutationError)),
  });

  if (status.isLoading) return <Splash />;
  if (status.data?.needsSetup) return <Navigate to="/setup" replace />;
  if (status.data?.user) return <Navigate to="/app" replace />;

  if (!status.data?.signupEnabled) {
    return (
      <AuthLayout title="Registration is closed" subtitle="This Cue instance is invite-only.">
        <p className="text-sm leading-relaxed text-muted">
          Ask an administrator to create an account for you, or set{" "}
          <code className="rounded bg-panel-2 px-1.5 py-0.5 text-xs">SIGNUP_ENABLED=true</code> and
          restart the server.
        </p>
        <Button className="mt-5 w-full" onClick={() => navigate("/login")}>
          Back to sign in
        </Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Create your account"
      subtitle="A workspace for your team on this server."
      footer={
        <p className="text-center text-sm text-muted">
          Already have an account?{" "}
          <Link to="/login" className="font-medium text-brand hover:underline">
            Sign in
          </Link>
        </p>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          setError(null);
          signup.mutate();
        }}
      >
        <Field label="Name" htmlFor="name">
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

        <ul className="space-y-1.5 rounded-lg bg-panel-2/60 p-3 text-[12px] text-muted">
          {[
            "No credit card, no seat limits",
            "Recordings stored on your server",
            "Optional local AI analysis",
          ].map((item) => (
            <li key={item} className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-success" />
              {item}
            </li>
          ))}
        </ul>

        {error ? (
          <p className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-[13px] text-danger">
            {error}
          </p>
        ) : null}

        <Button type="submit" variant="primary" className="w-full" loading={signup.isPending}>
          Create account
          <ArrowRight className="h-4 w-4" />
        </Button>
      </form>
    </AuthLayout>
  );
}
