# Oracle Reel worker + MCP + competitor analysis

Code-only slice. Nothing here signs up for anything, pays, publishes, or
connects a social account. The Oracle VM, queue endpoints and MCP data
wiring are follow-ups that need Sazid's go-ahead at each gate.

## 1. Oracle Reel worker (queue)

Domain state machine: `packages/domain/src/reel-render-job.ts`
(lease / heartbeat / retry-backoff / dead-letter / SHA-256 hash approval).
Worker: `apps/worker/src/reel-render-queue.ts` (polling contract),
`reel-render-pipeline.ts` (HyperFrames → FFmpeg fallback, Kokoro
voiceover, faster-whisper captions, script-timed caption fallback),
`reel-render-main.ts` (entrypoint), `Dockerfile.oracle` (ARM64).

### Queue polling contract (API side still to wire)

The worker is pull-only — no inbound port, no public IP needed:

| Call | Body | Response |
|---|---|---|
| `POST {KAIRO_QUEUE_URL}/reel-jobs/claim` | `{workerId, leaseMs}` | `200 {jobId, leaseId, brandId, contentId, inputFingerprint, request, uploadUrl}` or `204` idle |
| `POST …/reel-jobs/{id}/heartbeat` | `{leaseId}` | `200`, or `409` lease lost |
| `POST …/reel-jobs/{id}/complete` | `{leaseId, outputHash, outputUrl, renderer, voiceover, captions, toolVersions}` | `200` → job `awaiting-approval`; `409` lease lost, output discarded |
| `POST …/reel-jobs/{id}/fail` | `{leaseId, error, retryable}` | `200` → backoff retry or dead-letter |

Auth: `Authorization: Bearer {KAIRO_WORKER_TOKEN}`. The API applies the
domain transitions with `SELECT … FOR UPDATE SKIP LOCKED`. Completion
never publishes: the owner previews the MP4 and approves its exact
SHA-256 (`approveReelRenderJob` rejects a stale hash after a re-render).

### Env

| Var | Default | Notes |
|---|---|---|
| `KAIRO_QUEUE_URL` | — required | https base URL of the Kairo API |
| `KAIRO_WORKER_TOKEN` | — required | worker bearer token, set in the VM env file, never in git |
| `KAIRO_WORKER_ID` | `oracle-reel-1` | |
| `KAIRO_POLL_INTERVAL_MS` | `15000` | idle poll interval |
| `KAIRO_LEASE_MS` | `300000` | heartbeat defaults to lease/3 |
| `KAIRO_MAX_POLL_BACKOFF_MS` | `300000` | cap while queue unreachable |

### Fallback

Queue unreachable → exponential poll backoff, jobs stay queued in
Postgres. Worker offline → jobs wait; the existing in-process FFmpeg
encoder remains the fallback renderer. HyperFrames failure → FFmpeg
stills encode. Kokoro failure → silent Reel + script-timed captions.
faster-whisper failure → script-timed captions. Audio licence rules from
`reel-plan.ts` unchanged: only original/licensed/cleared audio baked in.

### Runbook — Oracle Cloud Always Free (when Sazid says go)

Signup needs Sazid himself: Oracle asks for a card for identity
verification even on Always Free, so **do not sign up from automation**.
When he is ready:

1. Sazid creates the Oracle Cloud account with his Gmail, adds the
   verification card himself, picks a home region with Ampere capacity
   (capacity for Always Free A1 is the usual blocker — try early, retry
   in off-peak hours, or accept a smaller shape first).
2. Create an Always Free Ampere A1 instance (ARM64, Ubuntu or Oracle
   Linux), 2–4 OCPU / 12–24 GB within the Always Free allowance.
   No inbound ports beyond SSH from Sazid's IP; the worker needs none.
3. Install Docker, clone the repo, build:
   `docker buildx build --platform linux/arm64 -f Dockerfile.oracle -t kairo-oracle-worker .`
   (build on the VM itself — it is already ARM64).
4. Create `/etc/kairo-oracle.env` (chmod 600) with `KAIRO_QUEUE_URL` and
   `KAIRO_WORKER_TOKEN` (token minted in Kairo, shown once).
5. Run with restart + model cache volume (Kokoro/Whisper weights
   download once, ~1–2 GB):
   `docker run -d --restart unless-stopped --env-file /etc/kairo-oracle.env -v kairo-models:/var/cache/kairo-models kairo-oracle-worker`
6. Verify: `docker logs` shows polling; enqueue a test Reel in Kairo,
   confirm it reaches awaiting-approval with a hash, approve it, and
   only then consider it live. `hyperframes doctor` inside the
   container checks Chromium/FFmpeg if a render fails.
7. Costs: Always Free shape = €0 while it stays within allowance.
   Watch the Oracle console for idle-reclamation policy on free
   instances; the poll loop keeps the VM lightly active, and a
   reclaimed VM only delays renders (jobs stay queued).

Pinned tools: HyperFrames `0.9.70` (npm), FFmpeg (Debian bookworm),
faster-whisper `1.2.1`, Kokoro `0.9.4` (Python 3.11 in the image;
Kokoro requires <3.13). Bump pins deliberately, re-run a test render,
never `latest` at render time.

## 2. MCP server (`services/mcp/`)

Stdio JSON-RPC (`initialize`, `ping`, `tools/list`, `tools/call`).
Read-only tools: `kairo.brand_facts`, `kairo.ideas`, `kairo.drafts`,
`kairo.calendar`. One write tool, `kairo.draft_create`, behind two
gates: server started write-enabled **and** an owner approval verified
server-side; it creates a draft only. There is deliberately **no
publish/schedule/send tool**.

Local/dev: `KAIRO_MCP_DATA_FILE=snapshot.json npm --prefix services/mcp start`
(snapshot shape in `src/server.ts`); client config in
`services/mcp/mcp.json`. Production wiring (API-backed data port +
approval verifier) is a follow-up; the shipped entrypoint is read-only.

## 3. Competitor analysis (manual, no scraping)

Domain: `packages/domain/src/competitor-analysis.ts` — manual profiles
(pillars, posts/week, format mix, example hooks), hook-pattern
classification, comparison vs the brand (pillar gaps, cadence delta vs
median, format deltas, hook patterns) with deterministic recommendations
that state their manual basis. UI: Insights → Competitors panel
(`apps/ui/app/insights/competitor-panel.tsx`), same pattern as Leads &
reviews. Persistence/API wiring is a follow-up; entries are session-only
in this slice and nothing is fetched from competitor accounts.
