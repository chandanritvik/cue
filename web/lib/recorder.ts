/**
 * Screen + microphone recorder with resilient chunked uploads.
 *
 * Design notes:
 * - getDisplayMedia/getUserMedia must be called from a user gesture.
 * - Chunks are uploaded sequentially so the server can append them in order.
 * - Recording is resumable at the file level: a re-started recording for the
 *   same participant replaces the previous (incomplete) file.
 */

export interface RecorderOptions {
  participantId: string;
  participantToken: string;
  onEnded?: () => void;
  onError?: (message: string) => void;
}

const MIME_CANDIDATES = [
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
  "video/mp4;codecs=avc1,mp4a.40.2",
  "video/mp4",
];

function pickMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "video/webm";
  for (const candidate of MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(candidate)) return candidate;
  }
  return "";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class SessionRecorder {
  private displayStream: MediaStream | null = null;
  private micStream: MediaStream | null = null;
  private outputStream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserData: Uint8Array<ArrayBuffer> | null = null;
  private recorder: MediaRecorder | null = null;
  private queue: Blob[] = [];
  private seq = 0;
  private draining = false;
  private uploadError: string | null = null;
  private finished = false;
  private startedAtMs = 0;
  private offsetMs = 0;
  private uploadedBytes = 0;
  private paused = false;

  readonly participantId: string;
  readonly participantToken: string;
  mimeType = "";
  hasMic = false;
  hasDisplayAudio = false;

  constructor(private readonly options: RecorderOptions) {
    this.participantId = options.participantId;
    this.participantToken = options.participantToken;
  }

  static isSupported(): boolean {
    return (
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getDisplayMedia) &&
      typeof MediaRecorder !== "undefined"
    );
  }

  /** Ask for screen + microphone. Must run inside a click handler. */
  async request(): Promise<{ hasMic: boolean; hasDisplayAudio: boolean; mimeType: string }> {
    if (!SessionRecorder.isSupported()) {
      throw new Error(
        "This browser cannot record the screen. Use a desktop version of Chrome, Edge or Firefox.",
      );
    }

    this.displayStream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 30 },
      audio: true,
    });

    try {
      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      this.hasMic = this.micStream.getAudioTracks().length > 0;
    } catch {
      this.hasMic = false;
    }

    const AudioCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    const context = AudioCtor ? new AudioCtor() : null;
    const destination = context?.createMediaStreamDestination() ?? null;
    if (context) {
      this.audioContext = context;
      await context.resume().catch(() => undefined);
      if (this.micStream) {
        const source = context.createMediaStreamSource(this.micStream);
        source.connect(destination!);
        this.analyser = context.createAnalyser();
        this.analyser.fftSize = 512;
        source.connect(this.analyser);
        this.analyserData = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
      }
      const displayAudio = this.displayStream.getAudioTracks();
      if (displayAudio.length > 0) {
        this.hasDisplayAudio = true;
        const source = context.createMediaStreamSource(new MediaStream(displayAudio));
        source.connect(destination!);
      }
    }

    const videoTracks = this.displayStream.getVideoTracks();
    const audioTracks = destination ? destination.stream.getAudioTracks() : [];
    this.outputStream = new MediaStream([...videoTracks, ...audioTracks]);
    this.mimeType = pickMimeType();
    if (!this.mimeType) {
      throw new Error("This browser cannot encode a webm or mp4 recording.");
    }

    for (const track of videoTracks) {
      track.addEventListener("ended", () => {
        this.options.onEnded?.();
      });
    }

    return { hasMic: this.hasMic, hasDisplayAudio: this.hasDisplayAudio, mimeType: this.mimeType };
  }

  getPreviewStream(): MediaStream | null {
    return this.displayStream;
  }

  /** 0–1 RMS level from the microphone. */
  getLevel(): number {
    if (!this.analyser || !this.analyserData) return 0;
    this.analyser.getByteTimeDomainData(this.analyserData);
    let sum = 0;
    for (let i = 0; i < this.analyserData.length; i += 1) {
      const value = (this.analyserData[i]! - 128) / 128;
      sum += value * value;
    }
    return Math.min(1, Math.sqrt(sum / this.analyserData.length) * 3);
  }

  async start(epochMs: number): Promise<void> {
    if (!this.outputStream) throw new Error("Request recording permission first.");
    this.offsetMs = Date.now() - epochMs;
    this.startedAtMs = Date.now();

    const startResponse = await fetch(
      `/api/public/participants/${this.participantId}/recording/start`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-participant-token": this.participantToken,
        },
        body: JSON.stringify({ mime: this.mimeType, offsetMs: this.offsetMs }),
      },
    );
    if (!startResponse.ok) {
      const payload = (await startResponse.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      throw new Error(payload?.error?.message ?? "Could not start the recording.");
    }

    this.recorder = new MediaRecorder(this.outputStream, {
      mimeType: this.mimeType,
      videoBitsPerSecond: 2_400_000,
      audioBitsPerSecond: 128_000,
    });
    this.recorder.addEventListener("dataavailable", (event) => {
      if (event.data && event.data.size > 0) {
        this.queue.push(event.data);
        void this.drain();
      }
    });
    this.recorder.start(3000);
    this.paused = false;
  }

  get elapsedMs(): number {
    return this.startedAtMs ? Date.now() - this.startedAtMs : 0;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  get isRecording(): boolean {
    return Boolean(this.recorder && this.recorder.state === "recording");
  }

  pause(): void {
    if (this.recorder?.state === "recording") {
      this.recorder.pause();
      this.paused = true;
    }
  }

  resume(): void {
    if (this.recorder?.state === "paused") {
      this.recorder.resume();
      this.paused = false;
    }
  }

  private async upload(blob: Blob): Promise<void> {
    const response = await fetch(
      `/api/public/participants/${this.participantId}/recording/chunk?seq=${this.seq}`,
      {
        method: "POST",
        headers: {
          "content-type": this.mimeType,
          "x-participant-token": this.participantToken,
        },
        body: blob,
      },
    );
    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      throw new Error(payload?.error?.message ?? "Recording upload failed.");
    }
    this.seq += 1;
    this.uploadedBytes += blob.size;
  }

  /** Upload queued chunks in order, retrying transient failures. */
  private async drain(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    while (this.queue.length > 0) {
      const blob = this.queue[0]!;
      let attempts = 0;
      for (;;) {
        try {
          await this.upload(blob);
          this.queue.shift();
          break;
        } catch (error) {
          attempts += 1;
          if (attempts >= 4) {
            this.uploadError = error instanceof Error ? error.message : "Recording upload failed.";
            this.options.onError?.(this.uploadError);
            this.draining = false;
            return;
          }
          await sleep(700 * attempts);
        }
      }
    }
    this.draining = false;
  }

  private async stopMediaRecorder(): Promise<void> {
    const recorder = this.recorder;
    if (!recorder) return;
    if (recorder.state === "inactive") return;
    await new Promise<void>((resolve) => {
      recorder.addEventListener("stop", () => resolve(), { once: true });
      try {
        recorder.stop();
      } catch {
        resolve();
      }
    });
  }

  private async waitForUploads(timeoutMs = 90_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while ((this.queue.length > 0 || this.draining) && !this.uploadError && Date.now() < deadline) {
      if (!this.draining && this.queue.length > 0) void this.drain();
      await sleep(150);
    }
    if (this.uploadError) throw new Error(this.uploadError);
    if (this.queue.length > 0) throw new Error("Recording upload did not finish in time.");
  }

  /** Stop encoding, flush all chunks, then finalize the server-side file. */
  async finish(): Promise<{ bytes: number }> {
    if (this.finished) return { bytes: this.uploadedBytes };
    this.finished = true;
    const durationMs = this.elapsedMs;

    await this.stopMediaRecorder();
    this.paused = false;
    try {
      await this.waitForUploads();
    } catch (error) {
      await this.abort();
      throw error;
    }

    if (this.uploadedBytes === 0) {
      await this.abort();
      return { bytes: 0 };
    }

    const response = await fetch(
      `/api/public/participants/${this.participantId}/recording/finish`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-participant-token": this.participantToken,
        },
        body: JSON.stringify({ durationMs }),
      },
    );
    if (!response.ok) throw new Error("Could not finalize the recording.");
    const payload = (await response.json()) as { bytes?: number };
    this.dispose();
    return { bytes: payload.bytes ?? this.uploadedBytes };
  }

  async abort(): Promise<void> {
    this.queue = [];
    try {
      await fetch(`/api/public/participants/${this.participantId}/recording/abort`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-participant-token": this.participantToken,
        },
        body: "{}",
      });
    } catch {
      // Best effort: the recording will be cleaned up by retention eventually.
    }
    this.dispose();
  }

  dispose(): void {
    try {
      this.recorder?.state !== "inactive" && this.recorder?.stop();
    } catch {
      // Already stopped.
    }
    for (const track of this.displayStream?.getTracks() ?? []) track.stop();
    for (const track of this.micStream?.getTracks() ?? []) track.stop();
    for (const track of this.outputStream?.getTracks() ?? []) track.stop();
    void this.audioContext?.close().catch(() => undefined);
    this.audioContext = null;
    this.analyser = null;
  }
}
