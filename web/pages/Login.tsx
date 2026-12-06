import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { Button, Field, Input } from "@/components/ui";
import { AuthLayout } from "@/components/AuthLayout";
import { Splash } from "@/components/Splash";
import { api, errorMessage } from "@/lib/api";
import { useStatus } from "@/lib/queries";

export function Login() {
  const status = useStatus();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const next = new URLSearchParams(window.location.search).get("next") || "/app";

  const login = useMutation({
    mutationFn: () => api("/auth/login", { method: "POST", body: { email, password } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["status"] });
      navigate(next, { replace: true });
    },
    onError: (mutationError) => setError(errorMessage(mutationError)),
  });

  if (status.isLoading) return <Splash />;
  if (status.data?.needsSetup) return <Navigate to="/setup" replace />;
  if (status.data?.user) return <Navigate to={next} replace />;

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to your Cue workspace."
      footer={
        status.data?.signupEnabled ? (
          <p className="text-center text-sm text-muted">
            New here?{" "}
            <Link to="/signup" className="font-medium text-brand hover:underline">
              Create an account
            </Link>
          </p>
        ) : null
      }
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          setError(null);
          login.mutate();
        }}
      >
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
        <Field label="Password" htmlFor="password">
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="••••••••••"
          />
        </Field>

        {error ? (
          <p className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-[13px] text-danger">
            {error}
          </p>
        ) : null}

        <Button type="submit" variant="primary" className="w-full" loading={login.isPending}>
          Sign in
          <ArrowRight className="h-4 w-4" />
        </Button>
      </form>
    </AuthLayout>
  );
}
