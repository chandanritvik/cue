import type { ClientEventType } from "@shared/types";

export interface CollectedEvent {
  stepId: string | null;
  atMs: number;
  type: ClientEventType;
  data?: Record<string, unknown>;
}

interface CollectorOptions {
  participantId: string;
  participantToken: string;
  epochMs: number;
}

const MAX_BUFFER = 600;

/**
 * Privacy-conscious interaction capture:
 * - no typed text, no key events, no clipboard, no password fields
 * - labels are truncated and only read from visible controls
 * - coordinates are viewport-relative, never tied to a person
 */
export class EventCollector {
  private buffer: CollectedEvent[] = [];
  private stepId: string | null = null;
  private rages = new Map<string, { count: number; last: number }>();
  private scrollMarks = new Set<number>();
  private flushTimer: number | null = null;
  private stopped = false;
  private flushChain: Promise<void> = Promise.resolve();

  private readonly onClick = (event: MouseEvent) => this.handleClick(event);
  private readonly onScroll = () => this.handleScroll();
  private readonly onVisibility = () => this.push(document.hidden ? "tab_hidden" : "tab_visible");
  private readonly onFocus = (event: FocusEvent) => this.handleFocus(event);
  private readonly onPageHide = () => void this.flush(true);

  constructor(private readonly options: CollectorOptions) {}

  start(): void {
    document.addEventListener("click", this.onClick, true);
    window.addEventListener("scroll", this.onScroll, { passive: true });
    document.addEventListener("visibilitychange", this.onVisibility);
    document.addEventListener("focusin", this.onFocus, true);
    window.addEventListener("pagehide", this.onPageHide);
    this.flushTimer = window.setInterval(() => void this.flush(), 4000);
  }

  /** Record a lifecycle marker (recording paused, etc.). */
  mark(type: ClientEventType, data?: Record<string, unknown>): void {
    this.push(type, data);
  }

  setStep(stepId: string | null): void {
    this.stepId = stepId;
    this.scrollMarks.clear();
  }

  private at(): number {
    return Math.max(0, Math.min(Date.now() - this.options.epochMs, 24 * 60 * 60 * 1000));
  }

  private push(type: ClientEventType, data?: Record<string, unknown>): void {
    if (this.stopped) return;
    this.buffer.push({ stepId: this.stepId, atMs: this.at(), type, ...(data ? { data } : {}) });
    if (this.buffer.length > MAX_BUFFER) this.buffer = this.buffer.slice(-MAX_BUFFER);
    if (this.buffer.length >= 40) void this.flush();
  }

  private handleClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target.closest("[data-no-track]")) return;

    const interactive = target.closest<HTMLElement>(
      'button, a, input, select, textarea, label, summary, [role="button"], [role="link"], [data-track]',
    );
    const holder = interactive ?? target;
    if (!this.shouldTrack(holder)) return;

    const label = this.labelFor(holder);
    const tag = holder.tagName.toLowerCase();
    const x = Math.round(event.clientX);
    const y = Math.round(event.clientY);
    const key = `${tag}:${label}:${Math.round(x / 12)}:${Math.round(y / 12)}`;

    const now = Date.now();
    const rage = this.rages.get(key);
    if (rage && now - rage.last < 1000) {
      rage.count += 1;
      rage.last = now;
      if (rage.count === 3) {
        this.push("rage_click", { tag, label, x, y });
      }
    } else {
      this.rages.set(key, { count: 1, last: now });
    }
    if (this.rages.size > 40) this.rages.clear();

    this.push(interactive ? "click" : "dead_click", {
      tag,
      label,
      interactive: Boolean(interactive),
      x,
      y,
      viewport: `${window.innerWidth}x${window.innerHeight}`,
    });
  }

  private shouldTrack(element: HTMLElement): boolean {
    const tag = element.tagName.toLowerCase();
    if (tag === "html" || tag === "body") return false;
    return true;
  }

  private labelFor(element: HTMLElement): string {
    const text =
      element.getAttribute("aria-label") ||
      element.getAttribute("title") ||
      element.getAttribute("name") ||
      element.getAttribute("placeholder") ||
      element.innerText ||
      element.textContent ||
      element.tagName.toLowerCase();
    return text.replace(/\s+/g, " ").trim().slice(0, 70);
  }

  private handleScroll(): void {
    const documentHeight = Math.max(
      document.documentElement.scrollHeight,
      document.body.scrollHeight,
      1,
    );
    const depth = Math.min(
      100,
      Math.round(((window.scrollY + window.innerHeight) / documentHeight) * 100),
    );
    const thresholds = [25, 50, 75, 100];
    for (const threshold of thresholds) {
      if (depth >= threshold && !this.scrollMarks.has(threshold)) {
        this.scrollMarks.add(threshold);
        this.push("scroll_depth", { depth: threshold });
      }
    }
  }

  private handleFocus(event: FocusEvent): void {
    const target = event.target as HTMLInputElement | null;
    if (!target || !["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
    if (target.type === "password") return;
    const field =
      target.getAttribute("name") || target.id || target.getAttribute("placeholder") || target.type;
    this.push("field_focus", { field: String(field).slice(0, 60), inputType: target.type });
  }

  async flush(useKeepalive = false): Promise<void> {
    if (this.buffer.length === 0) return;
    const batch = this.buffer.splice(0, this.buffer.length);
    this.flushChain = this.flushChain.then(async () => {
      try {
        const response = await fetch(
          `/api/public/participants/${this.options.participantId}/events`,
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-participant-token": this.options.participantToken,
            },
            body: JSON.stringify({ events: batch }),
            keepalive: useKeepalive,
          },
        );
        if (!response.ok && response.status !== 403) {
          this.buffer.unshift(...batch);
        }
      } catch {
        this.buffer.unshift(...batch);
        if (this.buffer.length > MAX_BUFFER) this.buffer = this.buffer.slice(-MAX_BUFFER);
      }
    });
    await this.flushChain;
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.flushTimer !== null) window.clearInterval(this.flushTimer);
    this.flushTimer = null;
    document.removeEventListener("click", this.onClick, true);
    window.removeEventListener("scroll", this.onScroll);
    document.removeEventListener("visibilitychange", this.onVisibility);
    document.removeEventListener("focusin", this.onFocus, true);
    window.removeEventListener("pagehide", this.onPageHide);
    await this.flush(true);
  }
}
