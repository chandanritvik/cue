import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { AiReportSection, ComputedReport } from "../../shared/types.js";
import { all, getSetting } from "../db.js";
import { recordingPath } from "./storage.js";
import type { RecordingRow } from "../types.js";

export interface AiConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
  temperature: number;
}

export interface TranscriptConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
}

function normaliseBase(value: string | null): string {
  return (value ?? "").trim().replace(/\/+$/, "");
}

export function getAiConfig(): AiConfig | null {
  const baseUrl = normaliseBase(getSetting("ai_base_url"));
  const model = (getSetting("ai_model") ?? "").trim();
  if (!baseUrl || !model) return null;
  return {
    baseUrl,
    model,
    apiKey: getSetting("ai_api_key") ?? "",
    temperature: Number.parseFloat(getSetting("ai_temperature") ?? "0.2") || 0.2,
  };
}

export function getTranscriptConfig(): TranscriptConfig | null {
  const baseUrl = normaliseBase(getSetting("transcript_base_url"));
  const model = (getSetting("transcript_model") ?? "").trim();
  if (!baseUrl || !model) return null;
  return { baseUrl, model, apiKey: getSetting("transcript_api_key") ?? "" };
}

/** Accept bases with or without a trailing /v1, which is the usual footgun. */
function apiUrl(baseUrl: string, suffix: string): string {
  const base = baseUrl.endsWith("/v1") ? baseUrl : `${baseUrl}/v1`;
  return `${base}${suffix}`;
}

function authHeaders(apiKey: string): Record<string, string> {
  return apiKey ? { authorization: `Bearer ${apiKey}` } : {};
}

const aiSchema = z.object({
  headline: z.string().min(1).max(240),
  summary: z.string().min(1).max(4000),
  themes: z
    .array(
      z.object({
        title: z.string().min(1).max(160),
        detail: z.string().min(1).max(1500),
        severity: z.enum(["low", "medium", "high"]).catch("medium"),
      }),
    )
    .max(8)
    .default([]),
  recommendations: z
    .array(
      z.object({
        title: z.string().min(1).max(160),
        detail: z.string().min(1).max(1500),
        priority: z.enum(["low", "medium", "high"]).catch("medium"),
      }),
    )
    .max(8)
    .default([]),
  quotes: z
    .array(
      z.object({
        text: z.string().min(1).max(600),
        context: z.string().max(240).optional(),
      }),
    )
    .max(10)
    .default([]),
});

function parseJsonLoose(text: string): unknown {
  const trimmed = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```$/, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

interface ChatResponse {
  choices?: Array<{ message?: { content?: unknown } }>;
  error?: { message?: string };
}

async function chatCompletion(
  config: AiConfig,
  messages: Array<{ role: "system" | "user"; content: string }>,
  options: { json: boolean; maxTokens: number },
): Promise<string> {
  const body: Record<string, unknown> = {
    model: config.model,
    messages,
    temperature: config.temperature,
    max_tokens: options.maxTokens,
  };
  if (options.json) body.response_format = { type: "json_object" };

  const doRequest = async (withJson: boolean) => {
    const payload = { ...body };
    if (!withJson) delete payload.response_format;
    return fetch(apiUrl(config.baseUrl, "/chat/completions"), {
      method: "POST",
      headers: { "content-type": "application/json", ...authHeaders(config.apiKey) },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(180_000),
    });
  };

  let response = await doRequest(options.json);
  if (!response.ok && options.json && (response.status === 400 || response.status === 422)) {
    response = await doRequest(false);
  }

  if (!response.ok) {
    const text = (await response.text().catch(() => "")).slice(0, 500);
    throw new Error(`AI endpoint returned ${response.status}. ${text}`);
  }

  const data = (await response.json()) as ChatResponse;
  const content = data.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === "object" && part && "text" in part ? String(part.text) : ""))
      .join("");
  }
  throw new Error(data.error?.message ?? "The AI endpoint returned an unexpected response.");
}

export async function generateAiReport(input: {
  testTitle: string;
  testDescription: string;
  metrics: ComputedReport;
  notes: Array<{ body: string; atMs: number | null }>;
  answers: Array<{ question: string; answer: unknown }>;
  transcripts: string[];
  localeHint: string;
}): Promise<AiReportSection> {
  const config = getAiConfig();
  if (!config) throw new Error("AI is not configured.");

  const payload = {
    study: { title: input.testTitle, description: input.testDescription },
    metrics: input.metrics,
    questionAnswers: input.answers,
    researcherNotes: input.notes,
    transcripts: input.transcripts,
  };

  const system = [
    "You are a senior usability researcher writing an evidence-based report for a product team.",
    "Only use the supplied study data. Never invent participants, quotes, numbers, or tasks.",
    "Be specific, concise, and practical. Call out friction, drop-off, and confusing steps.",
    "Every recommendation must be grounded in an observation from the data.",
    "Respond with a single JSON object and no prose outside it.",
    "The JSON shape must be:",
    '{"headline": string, "summary": string, "themes": [{"title": string, "detail": string, "severity": "low"|"medium"|"high"}], "recommendations": [{"title": string, "detail": string, "priority": "low"|"medium"|"high"}], "quotes": [{"text": string, "context": string}]}',
    `Write in ${input.localeHint}. Keep the summary under 220 words. Use at most 6 themes, 6 recommendations, and 5 quotes.`,
  ].join("\n");

  const user = `Here is the session data as JSON. Analyse it and produce the report.\n\n${JSON.stringify(
    payload,
  ).slice(0, 60_000)}`;

  const raw = await chatCompletion(
    config,
    [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    { json: true, maxTokens: 2400 },
  );

  const parsed = parseJsonLoose(raw);
  const validated = aiSchema.safeParse(parsed);
  if (!validated.success) {
    throw new Error("The AI response was not valid report JSON. Try a different model.");
  }

  return validated.data;
}

export async function testAiConnection(config: AiConfig): Promise<{
  latencyMs: number;
  sample: string;
  model: string;
}> {
  const started = Date.now();
  const raw = await chatCompletion(
    config,
    [
      { role: "system", content: "You are a health check. Reply with the single word: ready" },
      { role: "user", content: "ping" },
    ],
    { json: false, maxTokens: 32 },
  );
  return { latencyMs: Date.now() - started, sample: raw.slice(0, 200), model: config.model };
}

export async function transcribeRecording(participantId: string): Promise<string> {
  const config = getTranscriptConfig();
  if (!config) throw new Error("Transcription is not configured.");

  const recording = all<RecordingRow>(
    "SELECT * FROM recordings WHERE participant_id = ? AND status = 'ready'",
    participantId,
  )[0];
  if (!recording) throw new Error("There is no finished recording for this session.");

  const buffer = await readFile(recordingPath(recording.path));
  if (buffer.byteLength > 200 * 1024 * 1024) {
    throw new Error("Recording is too large to transcribe in one request.");
  }

  const extension = recording.mime.includes("mp4") ? "mp4" : "webm";
  const form = new FormData();
  form.append(
    "file",
    new Blob([new Uint8Array(buffer)], { type: recording.mime }),
    `session.${extension}`,
  );
  form.append("model", config.model);
  form.append("response_format", "json");

  const response = await fetch(apiUrl(config.baseUrl, "/audio/transcriptions"), {
    method: "POST",
    headers: authHeaders(config.apiKey),
    body: form,
    signal: AbortSignal.timeout(15 * 60_000),
  });

  if (!response.ok) {
    const text = (await response.text().catch(() => "")).slice(0, 500);
    throw new Error(`Transcription endpoint returned ${response.status}. ${text}`);
  }

  const data = (await response.json()) as { text?: string };
  if (!data.text || !data.text.trim()) throw new Error("The transcription was empty.");
  return data.text.trim();
}
