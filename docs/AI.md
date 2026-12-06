# AI and transcription (optional)

Cue has no mandatory AI dependency. The product works completely with AI disabled. When enabled, Cue talks to any server that implements the OpenAI-compatible endpoints below. That includes local runtimes and, if you explicitly choose, hosted APIs.

## Chat: report generation

Endpoint: `POST {base}/v1/chat/completions`

Configure in **Settings → AI analysis**:

- **Base URL** — e.g. `http://localhost:11434`, `http://host.docker.internal:11434`, or `https://your-gateway/v1`. Cue appends `/v1` if the URL does not already end with it.
- **Model** — the exact model name the server expects (e.g. `qwen2.5:7b-instruct`, `llama3.2`, `mistral-small`).
- **API key** — optional; sent as `Authorization: Bearer …`.
- **Temperature** — default `0.2`.

Press **Test connection** to send a tiny prompt and verify reachability before generating a report.

### Providers

| Runtime                      | Base URL example                    | Notes                                                                                                                                   |
| ---------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Ollama                       | `http://localhost:11434`            | `ollama serve`; pull a model first. On macOS/Windows + Docker use `host.docker.internal`. On Linux use the host IP or a shared network. |
| LM Studio                    | `http://localhost:1234`             | Enable the local server and an OpenAI-compatible endpoint.                                                                              |
| llama.cpp server             | `http://localhost:8080`             | Start with `--api` / server build; check the exact port.                                                                                |
| vLLM                         | `http://localhost:8000`             | Serves OpenAI-compatible routes.                                                                                                        |
| OpenRouter / OpenAI / others | `https://openrouter.ai/api/v1` etc. | Works, but participant content leaves your server.                                                                                      |

### What is sent

```json
{
  "study": { "title": "...", "description": "..." },
  "metrics": { "totals": {...}, "steps": [...], "questions": [...] },
  "questionAnswers": [{ "question": "...", "answer": "..." }],
  "researcherNotes": [{ "body": "...", "atMs": 1200 }],
  "transcripts": ["..."]
}
```

The payload is capped at roughly 60,000 characters. Video and audio are never included. Free-text answers and notes can contain personal data; review them before enabling a remote endpoint.

### Prompt contract

The system prompt asks for an evidence-bound usability report and a single JSON object:

```json
{
  "headline": "string",
  "summary": "string",
  "themes": [{ "title": "string", "detail": "string", "severity": "low|medium|high" }],
  "recommendations": [{ "title": "string", "detail": "string", "priority": "low|medium|high" }],
  "quotes": [{ "text": "string", "context": "string" }]
}
```

Cue requests JSON mode; if a server rejects `response_format`, it retries without it. The response is parsed leniently (code fences stripped), validated with Zod, and stored. Invalid JSON produces a visible error rather than a partial report. Generation is rate-limited to a handful of requests per minute per user.

AI output is a draft for a researcher, not an automatic decision. The UI labels it as generated and includes a verification note.

## Speech-to-text

Endpoint: `POST {base}/v1/audio/transcriptions` (multipart, `model` field, `response_format=json`).

Configure in **Settings → Speech-to-text**:

- **Base URL** — e.g. `http://localhost:8000`
- **Model** — e.g. `whisper-1`, `Systran/faster-whisper-small`, or whatever your server exposes.
- **API key** — optional.

Compatible servers include `faster-whisper-server`, `whisper.cpp` server builds and OpenAI-compatible gateways. Transcription is triggered per session from the review page and is limited to 200 MB per file. The resulting text is stored in the `recordings.transcript` column and included in future AI reports (up to four transcripts, 8,000 characters each).

Transcription can take a while on CPU. The request has a 15-minute timeout; the UI shows a spinner while it runs. There is no background job queue in v0.1.

## Docker networking cheat sheet

| Setup                                              | Base URL from Cue's container              |
| -------------------------------------------------- | ------------------------------------------ |
| Ollama on the host, Docker Desktop (macOS/Windows) | `http://host.docker.internal:11434`        |
| Ollama on the Linux host                           | `http://172.17.0.1:11434` (or host LAN IP) |
| Ollama in the same Compose project                 | `http://ollama:11434`                      |
| Remote server                                      | `http://10.0.0.5:11434`                    |

On Linux, `host.docker.internal` is not defined by default; add an `extra_hosts: ["host.docker.internal:host-gateway"]` entry or use the bridge address.

## Troubleshooting

- **`fetch failed` / timeout** — check the URL from inside the Cue container: `docker compose exec cue node -e "fetch('http://host:port/v1/models').then(r=>console.log(r.status)).catch(console.error)"`.
- **401** — the server expects an API key, or the key is wrong.
- **404** — the base URL already includes `/v1` differently than expected; try both forms.
- **Model not found** — use the exact name from `ollama list` / the provider dashboard.
- **Invalid report JSON** — some small models ignore JSON mode. Try a larger instruct model or a lower temperature.

## Privacy

AI is off until configured, and every call is user-initiated. There is no automatic summarisation in the background. See [PRIVACY.md](PRIVACY.md).
