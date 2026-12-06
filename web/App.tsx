import { lazy, Suspense, useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Splash } from "@/components/Splash";
import { AppShell } from "@/components/AppShell";
import { useStatus } from "@/lib/queries";
import { Landing } from "@/pages/Landing";
import { Login } from "@/pages/Login";
import { Signup } from "@/pages/Signup";
import { Setup } from "@/pages/Setup";

const Dashboard = lazy(() =>
  import("@/pages/Dashboard").then((module) => ({ default: module.Dashboard })),
);
const TestLayout = lazy(() =>
  import("@/components/TestLayout").then((module) => ({ default: module.TestLayout })),
);
const TestOverview = lazy(() =>
  import("@/pages/TestOverview").then((module) => ({ default: module.TestOverview })),
);
const Builder = lazy(() =>
  import("@/pages/Builder").then((module) => ({ default: module.Builder })),
);
const TestShare = lazy(() =>
  import("@/pages/TestShare").then((module) => ({ default: module.TestShare })),
);
const TestSessions = lazy(() =>
  import("@/pages/TestSessions").then((module) => ({ default: module.TestSessions })),
);
const SessionReview = lazy(() =>
  import("@/pages/SessionReview").then((module) => ({ default: module.SessionReview })),
);
const TestReport = lazy(() =>
  import("@/pages/TestReport").then((module) => ({ default: module.TestReport })),
);
const SettingsPage = lazy(() =>
  import("@/pages/Settings").then((module) => ({ default: module.SettingsPage })),
);
const PublicTest = lazy(() =>
  import("@/pages/PublicTest").then((module) => ({ default: module.PublicTest })),
);
const PublicReport = lazy(() =>
  import("@/pages/PublicReport").then((module) => ({ default: module.PublicReport })),
);
const NotFound = lazy(() =>
  import("@/pages/NotFound").then((module) => ({ default: module.NotFound })),
);

function ScrollToTop() {
  const location = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [location.pathname]);
  return null;
}

function Protected({ children }: { children: React.ReactNode }) {
  const status = useStatus();
  const location = useLocation();

  if (status.isLoading) return <Splash />;
  if (status.error) {
    return (
      <div className="grid min-h-screen place-items-center bg-canvas px-4">
        <div className="max-w-sm rounded-xl border border-line bg-panel p-6 text-center">
          <h1 className="text-sm font-semibold">Cannot reach the Cue server</h1>
          <p className="mt-1.5 text-sm text-muted">
            Check that the API is running, then refresh this page.
          </p>
        </div>
      </div>
    );
  }
  if (status.data?.needsSetup) return <Navigate to="/setup" replace />;
  if (!status.data?.user) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <>
      <ScrollToTop />
      <Suspense fallback={<Splash />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/setup" element={<Setup />} />

          <Route
            path="/app"
            element={
              <Protected>
                <AppShell />
              </Protected>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="tests/:testId" element={<TestLayout />}>
              <Route index element={<TestOverview />} />
              <Route path="build" element={<Builder />} />
              <Route path="share" element={<TestShare />} />
              <Route path="sessions" element={<TestSessions />} />
              <Route path="report" element={<TestReport />} />
            </Route>
            <Route path="sessions/:sessionId" element={<SessionReview />} />
          </Route>

          <Route path="/t/:token" element={<PublicTest />} />
          <Route path="/r/:token" element={<PublicReport />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </>
  );
}
