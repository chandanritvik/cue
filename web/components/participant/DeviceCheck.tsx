import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Mic, MicOff, Monitor, ShieldCheck } from "lucide-react";
import type { PublicTest } from "@shared/types";
import { Button, Callout, Card } from "@/components/ui";
import type { SessionRecorder } from "@/lib/recorder";

export function DeviceCheck({
  test,
  recorder,
  onReady,
  onSkip,
  epochMs,
}: {
  test: PublicTest;
  recorder: SessionRecorder;
  onReady: () => void;
  onSkip: () => void;
  epochMs: number;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"idle" | "requesting" | "ready" | "error">("idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const [hasMic, setHasMic] = useState(false);
  const [supported] = useState(
    () => "mediaDevices" in navigator && "getDisplayMedia" in navigator.mediaDevices,
  );
  const levelFrame = useRef<number>(0);

  useEffect(() => {
    if (state !== "ready") return;
    const loop = () => {
      setLevel(recorder.getLevel());
      levelFrame.current = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(levelFrame.current);
  }, [state, recorder]);

  const request = async () => {
    setState("requesting");
    setError(null);
    try {
      const result = await recorder.request();
      setHasMic(result.hasMic);
      if (videoRef.current) {
        videoRef.current.srcObject = recorder.getPreviewStream();
      }
      setState("ready");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Screen capture was not allowed. Try again and choose a window or tab.",
      );
      setState("error");
    }
  };

  const begin = async () => {
    setBusy(true);
    try {
      await recorder.start(epochMs);
      onReady();
    } catch (startError) {
      setError(startError instanceof Error ? startError.message : "Could not start recording.");
      setState("error");
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-xl">
      <div className="mb-5 text-center">
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-brand">
          Step 2 of 2
        </p>
        <h1 className="mt-1.5 text-xl font-semibold tracking-tight">Check your recording setup</h1>
        <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-muted">
          Choose the tab or window you’ll be using. Everything you say and see is recorded for this
          study.
        </p>
      </div>

      <Card className="overflow-hidden">
        <div className="relative aspect-video bg-black">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className="h-full w-full object-contain"
          />
          {state !== "ready" ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-panel-2/90 px-6 text-center">
              <div className="grid h-12 w-12 place-items-center rounded-2xl bg-panel text-brand shadow-card">
                <Monitor className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-ink">Your screen preview appears here</p>
              <p className="max-w-xs text-xs leading-relaxed text-muted">
                {supported
                  ? "We ask for one tab or window, plus your microphone. Nothing starts until you press start."
                  : "This browser does not support screen recording. Please use desktop Chrome, Edge or Firefox."}
              </p>
            </div>
          ) : null}
          {state === "ready" ? (
            <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-black/65 px-3 py-1.5 text-[11px] text-white backdrop-blur">
              <span
                className={`h-1.5 w-1.5 rounded-full ${hasMic ? "bg-success" : "bg-warning"}`}
              />
              {hasMic ? "Screen + microphone ready" : "Screen ready · no microphone"}
            </div>
          ) : null}
        </div>

        <div className="space-y-4 p-5">
          <div className="grid gap-2 sm:grid-cols-2">
            <StatusRow
              icon={Monitor}
              ok={state === "ready"}
              label="Screen"
              detail={state === "ready" ? "Sharing" : "Permission needed"}
            />
            <StatusRow
              icon={hasMic ? Mic : MicOff}
              ok={hasMic}
              label="Microphone"
              detail={
                hasMic ? "Connected" : state === "ready" ? "Not available" : "Permission needed"
              }
            />
          </div>

          {state === "ready" && hasMic ? (
            <div>
              <div className="mb-1 flex items-center justify-between text-[10.5px] text-faint">
                <span>Microphone level</span>
                <span>{level > 0.08 ? "We can hear you" : "Say something to test"}</span>
              </div>
              <div className="flex h-2 gap-0.5">
                {Array.from({ length: 28 }).map((_, index) => (
                  <div
                    key={index}
                    className={`h-full flex-1 rounded-full transition-colors ${
                      level * 28 > index ? "bg-success" : "bg-panel-2"
                    }`}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {error ? (
            <Callout tone="warning" icon={AlertTriangle}>
              {error}
            </Callout>
          ) : null}

          {!hasMic && state === "ready" ? (
            <Callout tone="warning" icon={MicOff}>
              No microphone was detected. You can continue, and the researcher will still see your
              screen.
            </Callout>
          ) : null}

          <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
            {state === "ready" ? (
              <Button variant="primary" size="lg" className="flex-1" loading={busy} onClick={begin}>
                Start session
              </Button>
            ) : (
              <Button
                variant="primary"
                size="lg"
                className="flex-1"
                loading={state === "requesting"}
                disabled={!supported}
                onClick={request}
              >
                <Monitor className="h-4 w-4" />
                Share screen & microphone
              </Button>
            )}

            {!test.settings.requireRecording ? (
              <Button size="lg" variant="ghost" onClick={onSkip}>
                Continue without recording
              </Button>
            ) : null}
          </div>

          <p className="flex items-center justify-center gap-1.5 text-center text-[11px] text-faint">
            <ShieldCheck className="h-3.5 w-3.5" />
            You can pause or stop sharing at any time. The recording never leaves the researcher’s
            server.
          </p>
        </div>
      </Card>
    </div>
  );
}

function StatusRow({
  icon: Icon,
  ok,
  label,
  detail,
}: {
  icon: typeof Monitor;
  ok: boolean;
  label: string;
  detail: string;
}) {
  return (
    <div className="flex items-center gap-2.5 rounded-lg border border-line bg-panel-2/40 px-3 py-2">
      <Icon className={`h-4 w-4 ${ok ? "text-success" : "text-muted"}`} />
      <div className="min-w-0 flex-1">
        <p className="text-[12px] font-medium text-ink">{label}</p>
        <p className="truncate text-[10.5px] text-faint">{detail}</p>
      </div>
      {ok ? <CheckCircle2 className="h-3.5 w-3.5 text-success" /> : null}
    </div>
  );
}
