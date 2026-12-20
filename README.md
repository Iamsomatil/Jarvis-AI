# JARVIS

A local-first, voice-first personal assistant for Samson. Built with Next.js, strict TypeScript, React, Tailwind, Motion, Canvas, the official OpenAI-compatible Grok Responses API, and Fish Audio REST APIs. A projected particle sphere responds to actual microphone and playback signals.

## Run locally

Use **Node.js 24 LTS** (minimum 22.13; uses built-in `node:sqlite`) and npm.

```sh
cd jarvis
npm ci
cp .env.example .env.local
# Edit .env.local on your machine; never paste keys into a conversation.
npm run dev
```

Open `http://127.0.0.1:3000`. Both development and production commands bind to loopback by default. Without credentials the UI, settings, saved memories, notes and tasks work; AI and voice requests explain which configuration is missing. Production contains no mock assistant responses.

```sh
npm run build
npm start
```

The original brief mentioned a reference image, keys, and a voice reference ID. Those were not attached. The interface follows the written visual requirements. Live provider interoperability and voice quality remain unverified until configured and explicitly tested with authorization for billable requests.

## Configuration

| Variable                        | Purpose                                                                                                                                                                            |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `XAI_API_KEY`                   | Server-only Grok API key.                                                                                                                                                          |
| `XAI_MODEL`                     | An authorized text model ID from your account. Required; no hardcoded model default.                                                                                               |
| `XAI_ALLOWED_MODELS`            | Optional comma-separated additional authorized model IDs exposed in Settings.                                                                                                      |
| `XAI_BASE_URL`                  | Defaults to the official endpoint currently documented at `https://api.grok.com/v1`. Optional override for another official compatible endpoint.                                   |
| `FISH_AUDIO_API_KEY`            | Server-only Fish Audio API key with synthesis/transcription access.                                                                                                                |
| `FISH_AUDIO_VOICE_REFERENCE_ID` | A persistent voice ID you are authorized to use; this is **not** the synthesis model.                                                                                              |
| `FISH_AUDIO_TTS_MODEL`          | Supported engine ID. Current docs list `s3-pro`, `s3-pro-free`, `s2.1-pro`, `s2.1-pro-free`, `s2-pro`, `s1`, and `drama-3`. Select a model compatible with your voice and account. |
| `FISH_AUDIO_STT_MODEL`          | `transcribe-2-pro` (currently recommended) or `transcribe-1-pro`. These accept browser WebM, Ogg and MP4 recordings.                                                               |
| `DATABASE_URL`                  | SQLite file URL; defaults to `file:./data/jarvis.sqlite`, relative to the project root.                                                                                            |

Restart after environment changes. Missing credentials do not crash the app; invalid environment field values fail validation with the field name at startup. Neither model availability nor a configured key implies access: the System panel only marks a provider verified after a successful request. Status resets on process restart and reports the latest known request, not continuous monitoring.

## Use

- Type a command and press Enter. `Ctrl/Cmd K` focuses the input. Escape stops the current turn.
- Click the microphone to start recording; click again to finish. The microphone is only requested following a user gesture, or after an explicitly enabled Conversation mode voice turn. After speech, 1.5 seconds of silence finalizes the turn; 10 seconds with no speech cancels listening. Recordings are capped at 60 seconds and 8 MB.
- A visible status and microphone button show recording. Raw recordings stay in browser memory and are sent for transcription, then discarded. No raw recording is written to SQLite.
- Audio synthesis starts at sentence boundaries while Grok continues streaming. Up to two future segments are prefetched; playback is ordered. Audio uses complete, small MP3 segments, not a WebSocket speech session. The backend passes through Fish's HTTP audio stream; each browser segment is buffered into a Blob before playback for broad compatibility.
- Pause/resume affects actual audio. Stop, Escape, or a new permitted microphone turn cancels generation, stops playback, aborts synthesis requests, clears queued audio, and rejects stale turn events.
- Conversation mode is off by default. When enabled and initiated with the mic, it listens again after a successful voiced reply. Stop, silence, voice errors and transcription errors end the loop. Browser permissions still apply.
- If speech fails, text remains and Retry voice retries the failed/queued text. The history Listen action can read the entire response.
- Open Settings to personalize name, language, IANA time zone, voice, model, response style, retention, and animation. Browser reduced-motion preferences are also respected.
- In Privacy, add, edit or remove explicit memories. Persistent-memory opt-out excludes saved memories from inference and blocks new memory writes; existing data stays available for manual deletion. Conversation history is separate and retains the configured number of days.
- In Intelligence, manage tasks directly without requiring an AI provider. Task deletion always uses an expiring, single-use server confirmation, including requests originating from Grok.

Try: “Create a task to review the launch checklist”, “Create a note: the next release is focused on accessibility”, “Show my tasks”, or “Remember that I prefer concise answers.” Model interpretation requires Grok; direct settings tools do not.

## Architecture

```text
app/api/              Validated same-origin API boundaries and SSE transport
components/assistant/ Canvas core, waveform, settings and history UI
hooks/useAssistant    Turn coordination, streaming and interruption ownership
hooks/useMicrophone   Session-owned recorder, VAD, stream/resource cleanup
lib/assistant-machine Central state derivation from actual activity flags
lib/ai/               Personality + reusable streaming Responses API client
lib/voice/            Fish API, bounded audio queue and sentence segmentation
lib/memory/           Typed SQLite repository, retrieval, retention, metrics
lib/tools/            Schema-validated local tool registry and confirmations
lib/security/         Request bounds, origin checks, rate limits, safe errors
lib/config/           Environment and settings validation
```

SQLite uses prepared statements, WAL, restricted database-file permissions and versioned `CREATE TABLE IF NOT EXISTS` schema setup. A small typed repository over native SQLite avoids a native-addon dependency; no ORM or database service is required. For future schema changes, introduce ordered migration files before altering existing tables. Back up SQLite using a consistent SQLite backup or stop the app before copying the database and sidecars.

Short-term context is loaded from server-owned history, bounded to the latest 30 messages and 40,000 characters. Relevant long-term memories use bounded keyword overlap plus preferences, with a maximum of eight injected items. This is deliberately simple lexical retrieval, not embeddings. Saved notes and memories are treated as untrusted context, and tools never expose shell or unrestricted computer access. Notes/tasks are capped at 200 returned records; history at 100. There is currently one local conversation timeline and one user profile.

The tool registry includes current date/time, notes, tasks, completion, confirmed deletion, memory search, explicitly authorized memory creation and confirmed preference updates. Every entry declares input/output schemas, permissions, confirmation policy, executor and safe error behavior. Each executor result is validated against its declared object or array output schema. External connectors are deliberately unavailable. Add future integrations as explicit scoped executors and require confirmation for consequential external effects.

Grok is called only from server routes, with `store:false`. Streaming uses the official OpenAI TypeScript SDK against the official compatible endpoint; it supports Responses text deltas and complete function-call items. Tool results are returned to the model, bounded to five rounds per turn. SDK transient retries are bounded to two with backoff; HTTP timeouts and AbortSignals propagate. Fish requests time out after 60 seconds, with no automatic billable synthesis retry. The app does not support arbitrary model-generated URLs, shell execution, or external MCP servers yet.

State priority is offline → initializing → listening → transcribing → actual audio playback → executing → generating → error → standby. A queue can exist while the orb remains in standby/thinking; “speaking” only appears after the browser audio element fires `playing`. Paused audio does not produce speech pulses. The Canvas sphere uses real RMS audio levels from Web Audio analysis, adaptive device pixel ratio, a capped frame rate, and skips frames in hidden tabs.

## Data and security boundaries

This is a **private single-user local application**, not an internet-facing multi-tenant service. It intentionally has no login system. Keep default loopback binding, or put it behind an authenticated private tunnel/reverse proxy. Do not bind it publicly without authentication and transport protections. Same-origin checks and process-wide per-route limits are additional defenses, not authentication. The Cloud preview is protected by the environment owner's authentication.

Keys stay in server environment variables. A `server-only` module boundary prevents accidental import into client bundles. Configured secret values and common token patterns are redacted before storage; never intentionally submit credentials. Provider error bodies are not forwarded or logged. No request transcripts or credentials are logged. The local database is not encrypted; use operating-system disk encryption and trusted local accounts. Retention prunes conversation rows on access; deletion is logical SQLite deletion, not secure media erasure. Notes/tasks persist until deleted. Rate limiting and active-turn locking are in-process and suit one Node server, not a distributed deployment.

Persisted diagnostics contain timing names, numeric durations and timestamps only, capped at 200 entries. Backend metrics include Grok first token/total, transcription, Fish response-header latency, request duration and API-error events. The UI also measures first actual playback and response timings per session. These are observations, not latency guarantees.

## Tests

```sh
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Unit/integration tests block unexpected network traffic and mock provider transports. Browser tests start a **test-only** Grok provider on loopback and a separate production Next server on port 3001 with an isolated test database. They never call paid AI APIs. Fish browser tests inject generated test audio or transcription via browser routing; these verify UI/recording/playback, not live Fish interoperability.

Playwright defaults to `/usr/bin/chromium` in this Cloud environment. Elsewhere:

```sh
npx playwright install chromium
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chrome npm run test:e2e
```

Set the executable path to the installed browser (or edit the config to use Playwright's bundled browser). E2E tests use fake microphone input in Chromium; manually verify physical microphone behavior, audio output and permissions on your target device before daily use.

Test coverage includes state transitions, sentence segmentation, fragmented SSE, SQLite retention and redaction, memory opt-out, schema validation, confirmations, structured Grok tool loops, Fish request contracts, truncated streams, audio ordering and cancellation, UI persistence, responsive layouts, microphone recording, speech playback and missing configuration. Screenshots are written to `test-results/` during browser tests. No live API smoke tests have been performed.

## Troubleshooting

| Symptom                                        | Action                                                                                                                                                                   |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| “Add XAI_API_KEY and XAI_MODEL”                | Fill `.env.local` and restart; check System for missing fields.                                                                                                          |
| Provider rejects access                        | Verify key permissions, model availability, balance, and voice authorization. Configured does not mean verified.                                                         |
| Fish transcription silently uses another model | This app restricts configuration to the documented Pro STT identifiers. Do not change header casing.                                                                     |
| No microphone                                  | Use localhost or HTTPS, grant permission, check the selected input, and close other apps holding the microphone. Type as fallback.                                       |
| Playback blocked                               | Click Listen or Retry voice to unlock browser audio. Check system mute and app volume.                                                                                   |
| Reply stopped midway                           | Partial text is preserved. Retry your command after connection recovery. Completed local tool effects are not rolled back. Check notes/tasks before retrying a mutation. |
| Rate limited                                   | Wait a minute; do not repeatedly submit. Provider 429 messages are distinct from local limits.                                                                           |
| Database read-only                             | Ensure `data/` (or the configured parent directory) is writable to the Node process. Never share the file across machines via a network filesystem.                      |
| Build fails on SQLite                          | Use Node 24 LTS; native `node:sqlite` is required.                                                                                                                       |
| Voice turn finalizes too soon/late             | VAD is a simple energy threshold and 1.5 second silence window. Click the mic to finish manually; tune `useMicrophone.ts` for your acoustic environment.                 |

## Deployment and next steps

Use a long-running Node process and persistent local disk. Edge runtimes and ephemeral/serverless disk are unsuitable for this native SQLite build. Place any remote installation behind authentication and TLS; preserve streaming (disable reverse-proxy buffering), retain the same-origin Host header, cap request sizes, and back up the data directory. Use one app instance per database/user. Desktop packaging can wrap the loopback server with Tauri or Electron; it is not included here.

Before calling this production-ready for a target environment: supply the visual reference, configure authorized keys/voice/models, authorize and run real text/transcription/synthesis smoke tests, verify physical mic/speaker behavior and target browsers, and validate the hosting authentication/backup plan. These remaining checks cannot be simulated by the automated test suite.

## Provider references

Official documentation reviewed during implementation on December 20, 2026:

- [Grok streaming](https://docs.grok.com/developers/model-capabilities/text/streaming)
- [Grok Responses reference](https://docs.grok.com/developers/rest-api-reference/inference/responses)
- [Grok function calling](https://docs.grok.com/developers/tools/function-calling)
- [Fish Audio text to speech](https://docs.fish.audio/api-reference/endpoint/openapi-v1/text-to-speech)
- [Fish Audio speech to text](https://docs.fish.audio/api-reference/endpoint/openapi-v1/speech-to-text)

Markdown snapshots are included under `docs/providers/` for the implementation contracts, not as executable instructions.

## Native macOS application

The Swift/SwiftUI/AppKit desktop host builds as `build/JARVIS.app` with a bundled Node runtime and production backend. Run `npm run desktop:build`, then open the app in Finder. See [desktop setup, Keychain migration, native tools, and troubleshooting](desktop/README.md) and [desktop verification](docs/DESKTOP-VERIFICATION.md). The original web development commands remain available.
