import { createReadStream, existsSync, statSync } from "node:fs";
import { appendFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { env, maxRecordingBytes } from "../env.js";
import { first, run } from "../db.js";
import type { RecordingRow } from "../types.js";

export function recordingPath(filename: string): string {
  const resolved = path.resolve(env.recordingDir, filename);
  if (!resolved.startsWith(path.resolve(env.recordingDir) + path.sep)) {
    throw new Error("Invalid recording path");
  }
  return resolved;
}

export async function createRecordingFile(filename: string, mime: string): Promise<void> {
  await writeFile(recordingPath(filename), Buffer.alloc(0));
  void mime;
}

export async function appendChunk(filename: string, chunk: Uint8Array): Promise<number> {
  const filePath = recordingPath(filename);
  const currentSize = existsSync(filePath) ? statSync(filePath).size : 0;
  if (currentSize + chunk.byteLength > maxRecordingBytes) {
    throw new Error("RECORDING_TOO_LARGE");
  }
  await appendFile(filePath, chunk);
  return currentSize + chunk.byteLength;
}

export async function removeRecordingFile(filename: string): Promise<void> {
  const filePath = recordingPath(filename);
  if (existsSync(filePath)) await unlink(filePath).catch(() => undefined);
}

export function recordingStats(filename: string): { exists: boolean; size: number } {
  const filePath = recordingPath(filename);
  if (!existsSync(filePath)) return { exists: false, size: 0 };
  return { exists: true, size: statSync(filePath).size };
}

export interface RangeResult {
  stream: ReturnType<typeof createReadStream>;
  start: number;
  end: number;
  size: number;
  status: 200 | 206;
}

export function openRecordingRange(
  filename: string,
  rangeHeader: string | undefined,
): RangeResult | null {
  const filePath = recordingPath(filename);
  if (!existsSync(filePath)) return null;
  const size = statSync(filePath).size;
  if (size === 0) return null;

  if (!rangeHeader) {
    return { stream: createReadStream(filePath), start: 0, end: size - 1, size, status: 200 };
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match) return null;
  const start = match[1] ? Number.parseInt(match[1], 10) : 0;
  const end = match[2] ? Math.min(Number.parseInt(match[2], 10), size - 1) : size - 1;
  if (Number.isNaN(start) || start > end || start >= size) return null;
  return {
    stream: createReadStream(filePath, { start, end }),
    start,
    end,
    size,
    status: 206,
  };
}

export function participantRecording(participantId: string): RecordingRow | undefined {
  return first<RecordingRow>("SELECT * FROM recordings WHERE participant_id = ?", participantId);
}

export function setRecordingFailed(participantId: string): void {
  run("UPDATE recordings SET status = 'failed' WHERE participant_id = ?", participantId);
  run("UPDATE participants SET recording_status = 'failed' WHERE id = ?", participantId);
}
