import { all, getSetting, run } from "../db.js";
import { env } from "../env.js";
import type { ParticipantRow } from "../types.js";
import { removeRecordingFile } from "./storage.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const INTERVAL_MS = 6 * 60 * 60 * 1000;

/**
 * Optional retention policy. Set it in Settings → Data, or with RETENTION_DAYS.
 * Off by default: deleting research data is never a surprise.
 */
export async function applyRetention(): Promise<number> {
  const configured = Number.parseInt(getSetting("retention_days") ?? String(env.retentionDays), 10);
  if (!Number.isFinite(configured) || configured <= 0) return 0;

  const cutoff = new Date(Date.now() - configured * DAY_MS).toISOString();
  const expired = all<ParticipantRow & { recording_path: string | null }>(
    `SELECT p.*, r.path AS recording_path
     FROM participants p LEFT JOIN recordings r ON r.participant_id = p.id
     WHERE p.created_at < ?`,
    cutoff,
  );

  for (const participant of expired) {
    if (participant.recording_path) await removeRecordingFile(participant.recording_path);
    run("DELETE FROM participants WHERE id = ?", participant.id);
  }
  return expired.length;
}

export function startRetentionJob(): void {
  const tick = () => {
    applyRetention()
      .then((count) => {
        if (count > 0) console.log(`[cue] retention removed ${count} old session(s)`);
      })
      .catch((error) => console.error("[cue] retention job failed", error));
  };
  tick();
  setInterval(tick, INTERVAL_MS).unref();
}
