# AGENTS.md — webhook-inspector

Webhook Inspector & Replay: capture, HMAC-verify, forward with durable retries, inspect, and replay webhooks.

## Authority & workflow

This file and `.opencode/rules/*.md` are the mandatory project instructions. Read the relevant rule before changing code. The archived design document lives at `docs/superpowers/specs/2026-12-24-webhook-inspector-design.md`; if it conflicts with this file, this file wins.

1. Execute `TASK.md` tasks **in order**. Do not skip ahead. Every task has a Gate; mark its checkbox `[x]` only after the Gate passes, and append the real command output summary under its **Evidence** line.
2. Write the failing test first, see it fail, implement, see it pass, run the task Gate, then commit (`git add ... && git commit -m "..."`). Never commit secrets, `.env*`, `node_modules`, `.output`, or generated junk.
3. **Do not build anything listed in the Non-goals section of the spec below.** If something is missing or ambiguous, stop and report the question; do not invent scope, extra pages, extra libraries, or "nice to have" features.
4. Use `bun` / `bunx` only. Do not add dependencies outside the ones allowed in this spec.
5. Assume internal library knowledge is outdated. Verify current official docs (Context7, web, package docs) before using an unfamiliar API; never guess signatures. Report verified vs unverified honestly.
6. Never fabricate test counts, benchmark numbers, or "measured" claims. Numbers in README/CV must come from actual runs you can reproduce.
7. Keep code idiomatic to the template: ES6 arrow functions only, explicit types, no `any`, infer from Zod/Drizzle schemas, no premature memoization, avoid `useState`/`useEffect` for derived or fetched data, filters/pagination in URL search params.

## Template conventions (mandatory; `.opencode/rules/*` remain authoritative)

The repo was created from `thanhhuy44/template-start`: TanStack Start + TanStack Router + TanStack Query, React 19, TypeScript strict, oRPC, Drizzle ORM + PostgreSQL, better-auth, shadcn/ui (Base UI, `base-nova`), Tailwind CSS v4, react-hook-form + zod, Vitest + Testing Library, Bun.

- **Commands**: `bun dev` (port 3000), `bun run test [path]`, `bun run lint`, `bun run format`, `bun run check`, `bun run build`, `bun run start`, `bun run db:generate`, `bun run db:migrate`, `bun run db:studio`, `bunx @better-auth/cli generate --config src/lib/auth/index.ts`, `bunx shadcn@latest add <component>`. Add a `typecheck` script (`tsc --noEmit`) and run it at task Gates.
- **Routing**: thin route files in `src/routes/` own routing, `validateSearch`, `loaderDeps`, loader prefetch via `context.queryClient` + `orpc.*.queryOptions(...)`, and page assembly. Never edit `src/routeTree.gen.ts` (use `bun run generate-routes`). Protected pages live under `src/routes/_authenicated/` (misspelling intentional). URL search params hold filters/search/pagination.
- **Feature modules**: mirror `src/features/todo/` originally: `index.tsx` page inside `ContextProvider`; `context/index.tsx` owns all queries/mutations/UI state (`action: null | "create" | "update" | "delete"`, `selected<Item>`); `components/*` and `modals/*` consume only `use<Feature>Context()` — never call `useQuery`/`useMutation` directly; unified upsert modal for create/edit; mutations toast, reset state, invalidate `orpc.<feature>.*.key()`; search input debounced 500ms, filter changes reset `page` to 1. (The template's `todo` demo is removed by TASK-0.1; keep the pattern.)
- **API (oRPC)**: procedures in `src/orpc/router/<feature>.ts`, registered in `src/orpc/router/index.ts`; validate with Zod; use `publicProcedure` / `protectedProcedure` from `src/orpc/procedure.ts`; list responses use `ListResponse<T>` from `src/types/index.d.ts`; client is `orpc` from `src/orpc/client.ts`.
- **Database & auth**: one table per file in `src/db/schema/`, re-exported from `src/db/schema/index.ts`; relations in `relations.ts`; infer `typeof table.$inferSelect` / `$inferInsert`; `src/db/index.ts` exposes the Drizzle `db`; migrations in `drizzle/`. better-auth: `src/lib/auth/index.ts` (Drizzle adapter, UUID ids, email/password, `tanstackStartCookies`), client `src/lib/auth/client.ts`, server functions `src/lib/auth/functions.ts`, catch-all route `src/routes/api/auth/$.ts`.
- **Env**: Bun loads `.env`/`.env.local`; `drizzle.config.ts` reads `.env.local` then `.env`. Extend `src/env.ts` for new server variables when a task says so; never expose non-`VITE_` vars to the client.
- **Testing**: every new/changed component or modal under `src/features/<name>/` MUST have/update tests in `src/features/<name>/__test__/` that mock the context hook: `vi.spyOn(ContextModule, "use<Feature>Context").mockReturnValue(...)` (no MSW/network mocks); cover loading, error, empty, loaded states and interactions with `@testing-library/user-event`. Pure domain tests live next to their module. Integration tests run against real Postgres (`TEST_DATABASE_URL`, default documented in `.env.example`) and truncate between tests.
- **Formatting/order**: Prettier (double quotes, 2 spaces, 80 width, sorted imports), ESLint TanStack config. Follow the component declaration order in `.opencode/rules/project-rules.md`.

## Non-negotiable quality bar

- Public-ready repo: MIT `LICENSE`, project `README.md` per task, GitHub description/topics (set via `gh repo edit` when published), CI workflow `.github/workflows/ci.yml` (install frozen lockfile, lint, typecheck, tests with Postgres service, build).
- Idempotent seed script and live demo account; `/healthz` endpoint; Dockerfile + Coolify deploy notes per task.
- Tests: pure units + real-Postgres integration + context-mocked component tests + Playwright e2e for the 3 critical flows in the spec. No network calls in tests (mock providers/fetch only).
- All API input validated with Zod; explicit limits and error codes from the spec; secrets/keys hashed and never logged; 404 (not 403) for cross-workspace resource access.
- IDs: uuid via `crypto.randomUUID()`; timestamps `timestamptz`; APIs use ISO 8601 UTC.
- Definition of done for the whole project: every TASK.md checkbox done with evidence, live build passes, README complete and honest, measured numbers only.

---

## 1. Intent

`webhook-inspector` is a developer tool to receive, verify, inspect, forward, retry, and replay webhooks. Each workspace has endpoints with an unguessable ingest URL and an HMAC signing secret. Sending a `POST` to the ingest URL stores the request immediately (headers, exact body bytes, signature verdict) and returns `202` without doing outbound work in the request path. A Postgres-backed worker forwards stored deliveries to the endpoint's forward URL with timeout, retries on 5xx/network errors using exponential backoff, and records every attempt; users can manually replay any delivery. The UI shows deliveries, pretty JSON body, headers, signature status, and the full attempt timeline.

**Why this project:** target role is Fullstack TypeScript + AI agent support; this project proves backend depth in the same TypeScript stack — raw request handling, HMAC verification, a durable job queue with `FOR UPDATE SKIP LOCKED`, exponential backoff, at-least-once forwarding, SSRF protection, and clean operator UI. It complements the AI-focused projects and is demoable with plain `curl`.

**Success looks like:** visitor logs in as demo, sees seeded endpoints and deliveries, opens a failed delivery with a retry chain (`502 → 200`), clicks Replay and watches a new attempt succeed against the built-in `/demo/receiver`, then creates an endpoint and sends a `curl` which appears in the list within 2s.

## 2. Goals (MVP)

- **G1 Auth & isolation** — better-auth email/password, one personal workspace per user created on signup; all endpoints, deliveries, attempts, and jobs scoped by workspace; cross-workspace access returns 404.
- **G2 Endpoint management** — create/edit/delete endpoints (name, optional `forwardUrl`, active toggle); unique unguessable slug (24 chars base62) in ingest URL `POST /hooks/{slug}`; signing secret generated (`whsec_` + 32 random bytes base64url); secret readable with masked/reveal toggle + copy; rotate secret (immediately affects verification of new deliveries); disable endpoint returns 410 on ingest; delete cascades deliveries/attempts/jobs.
- **G3 Ingest** — public `POST /hooks/{slug}` only (other methods `405` with `Allow: POST`); accepts any content type; max body 1 MB, max total headers 32 KB; stores exact body bytes + text when valid UTF-8, headers map, signature verdict; returns `202 { id }`; does DB writes only (no forwarding inline). Unknown slug `404`; disabled `410`.
- **G4 Signature verification** — header `X-Webhook-Signature: sha256=<64 lowercase hex>` computed as HMAC-SHA256(secret, raw body bytes); verdict `valid`, `invalid`, or `missing` stored per delivery; verification done at ingest against current secret; constant-time compare.
- **G5 Forwarding & retries** — if endpoint has `forwardUrl`, ingest schedules attempt #1; worker forwards original `POST` body bytes and original headers (minus hop-by-hop headers; plus `X-Webhook-ID`, `X-Webhook-Attempt`, `X-Webhook-Replay`), timeout 5s, no redirect following; 2xx = succeeded; 3xx/4xx = permanent failure; 5xx/network/timeout = retryable up to `RETRY_MAX_ATTEMPTS` (default 5) with exponential backoff (`RETRY_BASE_DELAY_MS` 5000 × 4^(retryCount)); every HTTP send is its own `forward_attempts` row; at-least-once semantics documented.
- **G6 Replay** — delivery detail Replay button creates a new attempt chain (`trigger: replay`) to the endpoint's current `forwardUrl` with the stored body/headers; disabled with hint if no `forwardUrl`; server rejects with `400 forward_url_missing`; replay works regardless of prior outcome.
- **G7 Delivery UI** — endpoints list; endpoint detail with copyable ingest URL, secret controls, active toggle, edit/delete; deliveries table with URL filters (`signatureStatus`, `forwardStatus`, pagination) and polling every 2s while visible; delivery detail with Body (pretty JSON or raw text, copy), Headers table, Attempts timeline (trigger, attempt #, status, HTTP status, duration, error, time); replay button; polling every 2s while attempts pending/running.
- **G8 Demo receiver & seed** — built-in public `POST/GET /demo/receiver` returning `200 { ok: true, received, ... }` used as seeded forward target; idempotent seed with demo user/workspace, 2 endpoints (one forwarded to `${APP_URL}/demo/receiver`, one without forward URL), ~12 deliveries including valid/invalid/missing signatures, a succeeded attempt, a `502 → 200` retry chain, and a permanent `404`; audit not needed.
- **G9 Ops** — `/healthz`, Dockerfile + Coolify deploy, Postgres 16, migrations, CI, responsive/accessible UI.

## 3. Non-goals (MUST NOT build)

- No event routing/filter/transform/mapping rules, no custom headers config UI, no response templating, no multiple forward targets, no fan-out.
- No producing/sending webhooks on a schedule, no cron/timer deliveries.
- No WebSocket/SSE live tail; polling only.
- No team invites/roles, multiple workspaces per user, billing, quotas, or plan limits.
- No automatic retention/cleanup job in MVP; deliveries stay until endpoint deleted (note in README; stretch only).
- No email/Slack notifications, no alerts, no SDK/CLI, no GraphQL, no public API beyond `/hooks/{slug}`.
- No replay editing: replay sends the exact stored body and headers (no modify-and-resend).
- No signature schemes beyond HMAC-SHA256 `sha256=<hex>`; no timestamp tolerance/replay-attack window.
- No redirect following on forward; 3xx is a failed attempt.
- No OAuth, no social login, no email verification/password reset email.
- No binary body viewer beyond hex/base64 note (store bytes; show UTF-8 preview or download/copy base64? see §6; keep simple: display UTF-8 with replacement or base64 text, copy raw base64 only if binary — no file download).
- No endpoint import/export.

## 4. Approaches considered

1. **Full webhook gateway with routing/transforms/retries** — rejected: scope too large, overlaps with integration platforms, weaker portfolio focus.
2. **Simple request bin (capture only)** — rejected: too shallow; no retry/idempotency/queue signal.
3. **Chosen: capture + verify + forward with durable Postgres-backed retry queue + replay** — shows backend systems depth with zero extra infra (no Redis/BullMQ), demoable with `curl` and no API keys.

Other calls: raw body stored as `bytea` to forward exactly and verify HMAC on original bytes; one personal workspace; Postgres `jobs` table + in-process worker (same pattern as project B); custom headers minimal and documented; SSRF guard blocking private addresses by default; no redirects; demo receiver inside the app.

## 5. Stack, constraints, environment

Follow the Authority & workflow and Template conventions sections above, plus `.opencode/rules/*`. Postgres 16. No Redis, no queue library, no new runtime dependency beyond template (Plain `fetch` for forwarding). Add `@playwright/test` dev dependency only.

| Variable                | Required | Default                        | Notes                                            |
| ----------------------- | -------- | ------------------------------ | ------------------------------------------------ |
| `DATABASE_URL`          | yes      | —                              | Postgres 16                                      |
| `BETTER_AUTH_SECRET`    | yes      | —                              | better-auth                                      |
| `BETTER_AUTH_URL`       | yes      | `http://localhost:3000`        | public origin                                    |
| `APP_URL`               | no       | `BETTER_AUTH_URL`              | used by seed for demo forward URL                |
| `PORT`                  | no       | `3000`                         | Nitro server                                     |
| `WORKER_POLL_MS`        | no       | `1000`                         | worker poll interval                             |
| `FORWARD_TIMEOUT_MS`    | no       | `5000`                         | per outbound attempt                             |
| `RETRY_BASE_DELAY_MS`   | no       | `5000`                         | backoff base                                     |
| `RETRY_MULTIPLIER`      | no       | `4`                            | delay = base * multiplier^retryCount             |
| `RETRY_MAX_ATTEMPTS`    | no       | `5`                            | attempts per chain (initial/replay counts as #1) |
| `ALLOW_PRIVATE_FORWARD` | no       | `false`                        | local dev/tests only; SSRF guard bypass          |
| `MAX_BODY_BYTES`        | no       | `1048576`                      | 1 MB ingest cap                                  |
| `STALE_JOB_MS`          | no       | `60000`                        | reclaim running jobs older than this             |
| `SEED_DEMO_EMAIL`       | no       | `demo@webhook-inspector.local` | seed script                                      |
| `SEED_DEMO_PASSWORD`    | no       | `demo-password-2027`           | seed script; override/document                   |

Limits: body 1 MB (`413 payload_too_large`); total header bytes 32 KB (`431 headers_too_large`); endpoint name ≤ 120; forwardUrl ≤ 2048 and must parse as `http:`/`https:`; secret 49 chars (`whsec_` + 43); slug 24 chars `[A-Za-z0-9]`; page size default 20 max 100.

## 6. Data model (Drizzle, Postgres 16)

All ids uuid via `crypto.randomUUID()`, timestamps timestamptz.

- better-auth tables unchanged.
- `workspaces`: `id`, `ownerUserId` unique FK `user.id`, `name`, `createdAt`. Helper `getOrCreateWorkspace(userId)`.
- `endpoints`: `id`, `workspaceId`, `name`, `slug` text unique, `secret` text (plaintext signing secret; never logged; returned to workspace owner UI), `forwardUrl` text null, `active` bool default true, `createdAt`, `updatedAt`. Index (`workspaceId`, `createdAt` desc).
- `deliveries`: `id`, `endpointId` FK cascade, `workspaceId`, `method` text default `'POST'`, `headers` jsonb (object `lowercased name -> string value`, duplicate headers joined with `", "`), `body` `bytea` not null (exact bytes), `bodyText` text null (UTF-8 decoded when valid), `isBinary` bool default false, `contentType` text null, `bodySize` int, `signatureStatus` enum `signature_status` = `valid|invalid|missing`, `signatureHeader` text null (raw header value capped 256 chars), `receivedAt` default now, `createdAt` default now. Indexes (`endpointId`, `receivedAt` desc), (`workspaceId`, `receivedAt` desc).
- `forward_attempts`: `id`, `deliveryId` FK cascade, `workspaceId`, `endpointId` (denormalized for queries? optional; include for easy scoping), `attemptNumber` int, `retryCount` int default 0, `trigger` enum `attempt_trigger` = `initial|replay|retry`, `status` enum `attempt_status` = `pending|running|succeeded|failed`, `responseStatus` int null, `responseSnippet` text null (first 512 chars, never HTML? just text), `error` text null (≤ 500), `durationMs` int null, `createdAt` default now, `startedAt` null, `finishedAt` null. Unique (`deliveryId`, `attemptNumber`); indexes (`workspaceId`, `status`), (`deliveryId`, `attemptNumber`).
- `jobs`: `id`, `attemptId` unique FK cascade, `status` enum `job_status` = `queued|running|done`, `runAt` timestamptz default now, `lockedAt` null, `lastError` text null, `createdAt`, `updatedAt`. Index (`status`, `runAt`). (Jobs never stay failed: terminal attempt failure marks job done and stores lastError.)

Attempt numbering: per delivery monotonic starting at 1. Retry chain: a chain begins at an attempt with `trigger` `initial` or `replay` (`retryCount = 0`); each automatic retry creates the next attempt with `trigger = retry`, `retryCount = previous.retryCount + 1`, sharing the chain; retries stop when `retryCount + 1 >= RETRY_MAX_ATTEMPTS` (i.e., 1 initial + up to 4 retries with default 5) or on permanent failure. Manual replay always starts a fresh chain and is allowed anytime (including while a previous chain is retrying).

Derived delivery forward status (for list filter/UI): if no forwardUrl or no attempts → `not_forwarded`; else status of the latest attempt by `attemptNumber` (`pending|running|succeeded|failed`). SQL filter accepts `not_forwarded|pending|running|succeeded|failed`.

## 7. Ingest contract (`POST /hooks/{slug}`)

Implemented as a TanStack Start server route reading the raw request (`request.arrayBuffer()`), not an oRPC procedure (no session, arbitrary content type). Steps:

1. Resolve endpoint by slug. Not found → `404 { error: { code: "endpoint_not_found", message } }`; inactive → `410 { error: { code: "endpoint_disabled", message } }`.
2. Method must be POST → `405` with `Allow: POST`.
3. Reject declared or actual body > `MAX_BODY_BYTES` → `413 { error: { code: "payload_too_large", message } }` (also enforce while reading: check `content-length` then abort/limit stream; implementation must not buffer unbounded input — verify Nitro/h3 raw body handling at plan time).
4. Header size: sum of `name.length + value.length + 4` over all headers > 32768 → `431 { error: { code: "headers_too_large", message } }`.
5. Signature verdict: read `x-webhook-signature` (case-insensitive). Missing → `missing`. Present: must match `/^sha256=([0-9a-f]{64})$/i` and equal HMAC-SHA256(endpoint.secret, rawBodyBytes) hex via `crypto.timingSafeEqual` (compare hex/bytes of equal length); else `invalid`.
6. Insert delivery + if `endpoint.forwardUrl` is non-null: insert attempt #1 (`trigger initial`, `status pending`) and a queued job `runAt = now`. All in one DB transaction.
7. Return `202` JSON `{ id: delivery.id }` (headers `Content-Type: application/json`). Ensure no outbound `fetch` is awaited in this handler (unit/integration assertion).

Header object: lowercased names; arrays joined with `", "`; values as received. Never log body of auth/cookie headers? Logs in app should avoid request bodies/headers by default.

## 8. Worker & forwarding rules

Worker is started by a Nitro plugin on server boot (also export `startForwardWorker()` and `runForwardOnce()` for tests; do not start in unit tests). Every `WORKER_POLL_MS`:

1. Reclaim stale: jobs `running` with `locked_at < now() - STALE_JOB_MS` → set `queued`, `locked_at = null`.
2. Claim up to 5: `UPDATE jobs SET status='running', locked_at=now(), updated_at=now() WHERE id IN (SELECT id FROM jobs WHERE status='queued' AND run_at <= now() ORDER BY run_at FOR UPDATE SKIP LOCKED LIMIT 5) RETURNING *`.
3. For each claimed job, load attempt, delivery, endpoint. If any missing → mark job `done` (cascade cleanup).
4. If endpoint `active = false` or `forwardUrl` null → attempt failed permanently `endpoint_unavailable` (no send), job done.
5. If attempt still `pending`: set `running`, `startedAt=now`. (If a stale job was reclaimed, attempt may be `running`; re-execute — at-least-once, duplicate outbound possible after crash; documented; receivers should use `X-Webhook-ID`.)
6. Validate `forwardUrl` via SSRF guard (below) **on every attempt**. Blocked/invalid → permanent failure error `blocked_url` or `invalid_url`.
7. Build headers: start from stored delivery headers; drop hop-by-hop/request-specific: `host`, `content-length`, `connection`, `keep-alive`, `transfer-encoding`, `te`, `trailer`, `upgrade`, `proxy-authorization`, `proxy-connection`, `expect`; remove any existing `x-webhook-id`, `x-webhook-attempt`, `x-webhook-replay` then add:
   - `X-Webhook-ID: <deliveryId>`
   - `X-Webhook-Attempt: <attemptNumber>`
   - `X-Webhook-Replay: true` when the chain started with `trigger = replay`, else `false`
   - `User-Agent: webhook-inspector/1.0`
     Keep original `X-Webhook-Signature` and `Content-Type` as received.
8. `fetch(forwardUrl, { method: "POST", headers, body: delivery.body, redirect: "manual", signal: AbortSignal.timeout(FORWARD_TIMEOUT_MS) })`. Read response text up to 512 chars for snippet (safely, cap read); measure `durationMs`.
9. Outcome:
   - `2xx` → attempt `succeeded` (responseStatus, snippet, durationMs, finishedAt), job `done`, lastError null.
   - `3xx` or `4xx` → attempt `failed` permanent (`error = "http_<status>"`), job `done`.
   - `5xx`, timeout, network error, or SSRF-blocked? (blocked is permanent above) → attempt `failed` with error (`http_<status>`, `timeout`, `network_error: <msg>` truncated). Then if `attempt.retryCount + 1 < RETRY_MAX_ATTEMPTS`: compute delay `RETRY_BASE_DELAY_MS * RETRY_MULTIPLIER^(attempt.retryCount)` (retryCount 0 → base delay), create next attempt `{ attemptNumber: attemptNumber+1, trigger: retry, retryCount: retryCount+1, status: pending }` + queued job `runAt = now + delay`, `lastError` on current job, mark job `done`. Else terminal: job `done`, no new attempt.
10. Errors during processing must never crash the loop; catch, log without secrets, mark attempt failed (`internal_error`) and job done (or leave queued? define: mark failed + done).
11. Worker processes jobs sequentially within a tick; overlapping ticks are prevented by an in-process `running` flag.

SSRF guard (`src/lib/http/guard.ts`): same address rules as project B: only http/https, no credentials, resolve all A/AAAA records, reject loopback/private/link-local/CGNAT/multicast/unspecified/reserved (`127/8`, `10/8`, `172.16/12`, `192.168/16`, `169.254/16`, `100.64/10`, `0/8`, `::1`, `fc00::/7`, `fe80::/10`, `::ffff:127.0.0.1` etc.), reject literal IPs in blocked ranges, block non-default ports? No — allow any port (webhooks commonly use custom ports); document. `ALLOW_PRIVATE_FORWARD=true` bypasses IP checks for local dev/tests only. Note DNS rebinding is not fully prevented by pre-resolve check; acceptable for MVP, document limitation.

## 9. Replay contract

Session oRPC mutation `delivery.replay({ deliveryId })`: workspace-scoped; validate endpoint has `forwardUrl` and is active? Allow replay if `forwardUrl` present even if endpoint inactive? Define: require active endpoint + forwardUrl, else `409 endpoint_unavailable` / `400 forward_url_missing` (messages distinct). In one transaction: compute `nextAttemptNumber = max(attemptNumber)+1` for delivery (row lock delivery or unique retry loop), insert attempt `{ attemptNumber: next, trigger: replay, retryCount: 0, status: pending }` + queued job `runAt = now`; return `{ attemptId, attemptNumber }`. UI toasts and polls.

Also `GET /demo/receiver` and `POST /demo/receiver`: public, no DB writes, returns `200` JSON `{ ok: true, method, receivedAt, contentType, bodySize, body: <parsed JSON if valid JSON else first 2000 chars>, headerCount }`. Used by seeded endpoint `forwardUrl = ${APP_URL}/demo/receiver`. No auth; document it's demo-only and harmless.

## 10. Internal API (oRPC, session)

Routers: `endpoint`, `delivery`. All protected, workspace scoped, zod input, list returns `ListResponse<T>`.

- `endpoint.list({ page, limit, q? })` — table data incl. derived latest delivery status? Keep list summary: id, name, slug, active, forwardUrl, createdAt, deliveryCount (simple count) optional.
- `endpoint.get({ id })` — endpoint incl. `ingestPath = /hooks/${slug}` and secret (only workspace owner is the only user; allowed) and counts.
- `endpoint.create({ name, forwardUrl? })` → generates slug + secret; returns endpoint.
- `endpoint.update({ id, name?, forwardUrl? (string | null), active? })`.
- `endpoint.rotateSecret({ id })` → returns endpoint with new secret.
- `endpoint.delete({ id })` — cascade.
- `delivery.list({ endpointId, page, limit, signatureStatus?, forwardStatus?, q? })` — `forwardStatus` computed via latest attempt subquery; filters combined with AND; ordered `receivedAt desc, id desc`.
- `delivery.get({ id })` — delivery (incl. `bodyText`, `isBinary`, `bodyBase64` only when binary? Keep `bodyText` + `bodySize` + when binary return `bodyBase64`), headers, endpoint summary, attempts ordered `attemptNumber asc`.
- `delivery.replay({ deliveryId })` as §9.

Keep secret only in `endpoint.get`/`create`/`update`/`rotateSecret` responses (session owner). Never include secrets in delivery or list payloads. Logs must not print secrets.

## 11. UI & routes

Public: `/` pitch + sign in; `/login`, `/register`; `/hooks/{slug}` ingest route (server route, not UI); `/demo/receiver` server route.

Authenticated under `/_authenicated` (personal workspace):

- `endpoints` — index/list: table or cards with name, ingest URL + copy, forward URL (or "Not forwarding"), active badge, delivery count, created, actions (open). "New endpoint" modal: name, optional forwardUrl (validate URL client + server); create success navigates to detail with toast. Empty state with CTA.
- `endpoints/$endpointId` — header: name, active toggle (switch), ingest URL copy field, secret field masked `••••••••` with reveal/copy, rotate secret confirm, edit modal (name/forwardUrl), delete confirm (type name or simple confirm modal; states cascade warning). Deliveries table below: URL filters `page`, `limit`, `signatureStatus`, `forwardStatus`; rows show received time, signature badge (green valid / red invalid / gray missing), forward status badge (with latest HTTP code), body size, link; auto-refresh every 2s while on page (pause when tab hidden via TanStack Query default refetch behavior). Empty state shows copyable `curl -X POST <origin>/hooks/<slug> -H 'X-Webhook-Signature: sha256=<computed>' -d '{"hello":"world"}'` hint (compute example signature server-side? Simpler: show curl without signature and note signing formula; or compute a sample `sha256=…` for literal body using current secret server-side in loader for copy — nice touch; keep as optional detail). At minimum show the unsigned curl example.
- `endpoints/$endpointId/deliveries/$deliveryId` (or `deliveries/$deliveryId`) — summary cards: signature badge, forward latest status, received time, method, size, content type. Actions: Replay button (disabled with tooltip if no forwardUrl/inactive), back link. Tabs: **Body** (if JSON pretty-printed with 2 spaces and copy button; else monospace text preserving whitespace; binary → base64 note), **Headers** (two-column table), **Attempts** (timeline/list: attempt #, trigger badge, status badge, HTTP status, duration ms, error, started/finished, response snippet collapsible). Polls 2s while any attempt pending/running.
- All lists: loading skeletons, empty states, toasts, accessible controls, responsive tables (horizontal scroll on mobile).

## 12. Seed data (`bun run db:seed`)

Idempotent: skip if demo user/workspace exists. Otherwise:

- Demo user (verified), workspace.
- Endpoint A `Demo endpoint` with `forwardUrl = ${APP_URL}/demo/receiver`, active; Endpoint B `No forward target` with `forwardUrl = null`, active. Secrets generated and printed to stdout once (not committed).
- Deliveries for A (10): timestamps spread over last 24h; JSON bodies e.g. `{"event":"order.created","id":"ord_1001",...}` and one non-JSON text body; signature verdicts: 7 valid, 2 invalid (wrong hex), 1 missing; headers include `content-type`, `user-agent`, `x-webhook-signature` (except missing), plus varied custom headers.
  - Attempts (pre-seeded, finished):
    - delivery 1: attempt #1 succeeded 200 (duration 42ms, snippet `{"ok":true...}`).
    - delivery 2: chain `initial` 502 (failed) → attempt #2 `retry` succeeded 200 (shows retry chain).
    - delivery 3: attempt #1 failed 404 permanent.
    - delivery 4: attempt #1 failed `timeout` and (simulate max attempts reached? keep simple: one failed attempt `timeout` with retryCount=1? If we seed a pending job it will retry on seed running worker — avoid pending jobs at seed end; mark chain terminal with retryCount=1? Inconsistent with max 5. Better seed a failed 500 chain that reached max? That's 5 attempts many rows; skip; only seed finished outcomes: succeeded, 502→200 chain, 404, timeout terminal? Terminal timeout without retries violates invariant. Use a `network_error` permanent? Network errors are retryable. For seed, only seed 200, 502→retry 200, 404, and one `blocked_url` permanent failure? blocked_url occurs only if forwardUrl blocked; can't pre-seed easily. Define seed attempts: succeeded (several), 502→retry succeeded chain, 404 permanent; leave remaining deliveries `not_forwarded`? They have forwardUrl so derived status would not_forwarded if no attempts — consistent enough? If forwardUrl set and delivery has no attempts, worker would never process since no job; derived status `pending`? Our derived says "if no attempts → not_forwarded" even with forwardUrl. For seed, give every A delivery at least one attempt, or seed some as "no attempts" to show not_forwarded? Avoid inconsistency: give every delivery in A a finished attempt; B deliveries have no attempts (not_forwarded). Good: A 10 deliveries each with attempt #1 succeeded except 2 (retry chain) and 1 (404). Total attempt rows ~12.
- Deliveries for B (2) with no forwardUrl and no attempts; signature verdicts mixed; shown as not forwarded.

## 13. Acceptance criteria

- Ingest endpoint: unknown slug 404; disabled 410; non-POST 405 + Allow header; >1 MB 413; >32 KB headers 431; valid signature 202; invalid signature stored `invalid`; missing `missing`; headers lowercased and joined; binary body preserved byte-exact in DB and on forward (test with bytes incl. non-UTF8); returns 202 without invoking outbound fetch (mock global fetch, assert not called during ingest).
- HMAC helper unit tests: signature computed over exact bytes; case-insensitive hex accepted? Spec: regex allows hex upper/lower but comparison hex lowercase; standard example vector validated; malformed rejected.
- Worker: success 200 records status/snippet/duration; 502 schedules retry with exact backoff delay (`base * mult^retryCount`) and next attempt `retry`; max attempts stops; 404/302 no retry; timeout/network error retry; endpoint disabled/no forwardUrl permanent failure without fetch; stale running job reclaimed after STALE_JOB_MS; job/attempt states consistent; replay creates fresh chain and succeeds against `/demo/receiver`; headers filtered/added correctly (assert forwarded headers contain X-Webhook-ID/Attempt/Replay, no hop-by-hop, original signature kept); redirect not followed.
- SSRF: guard rejects localhost/private/link-local/CGNAT/IPv6 loopback/credentials URL; `ALLOW_PRIVATE_FORWARD=true` allows in dev tests; per-attempt validation (endpoint forwardUrl changed to private after create is blocked at send time).
- Isolation: workspace B cannot list/get/replay workspace A endpoint or delivery (404); API never returns secret except own endpoint get/create/edit/rotate.
- Pagination/filter: delivery list filters by signatureStatus/forwardStatus combine correctly; forwardStatus derived from latest attempt; ordering stable.
- UI e2e (Playwright, seeded DB): (1) login → endpoints → open Demo endpoint → see deliveries filter valid signature → open failed/404 delivery → Attempts tab shows error; (2) replay delivery on Demo endpoint → new attempt appears and succeeds (worker running in test server); (3) create endpoint → POST via request fixture to `/hooks/{slug}` with valid signature → delivery appears → open Shows Body/Headers/valid badge.
- Seed idempotent (run twice); `/healthz` 200; CI green: lint, `bunx tsc --noEmit` (`typecheck` script), unit+integration tests (postgres:16 service), build.
- README complete per shared checklist; live URL on Coolify; demo credentials work; `curl` example and signing snippet in README verified against live.

## 14. Test plan

- Pure units: HMAC verify/sign, slug/secret/key? (no keys here), header filtering/added header builder, backoff calculator, retry-chain rule, SSRF IP classifier, derived status helper, URL validation.
- Integration (real Postgres): ingest route via app/server fetch or handler call (multipart not needed; raw body); raw byte preservation; worker tick (`runForwardOnce`) with mocked global fetch for outcomes; job claim/reclaim with two concurrent workers? (single worker test enough + SKIP LOCKED SQL); replay transaction/attempt numbering; cascade delete; isolation; filters/pagination.
- Component tests (template pattern): endpoint upsert modal, delivery filter form, secret reveal/copy control, attempts timeline rendering states.
- Playwright: 3 flows in §13 against production build + migrated + seeded test DB with worker started; use ephemeral port; reset DB per run.
- CI: `postgres:16` service; env `TEST_DATABASE_URL`; lint, typecheck, tests, build.

## 15. Deployment & docs

- Dockerfile build from template; Coolify app + Postgres 16 resource; run `bun run db:migrate` on release; seed once; keep single replica (in-process worker assumes one process; document non-goal horizontal scaling/multiple replicas). Env per §5. `/healthz` `SELECT 1` → `{ ok: true }` or 500.
- README: pitch, live URL, demo login, screenshots (delivery detail with retry chain + replay), architecture diagram (sender → `/hooks/:slug` → Postgres → worker → forwardUrl; browser UI), curl + HMAC signing example (Node one-liner and/or bash openssl), local setup, env table, test commands, measured numbers section only with measured values, design decisions (Postgres queue, bytea raw body, at-least-once, no redirects, SSRF), non-goals, single-replica note.

## 16. Open items left to the builder

- Raw body reading in TanStack Start/Nitro server route with size enforcement without unbounded buffering (verify h3/Nitro request APIs at plan time).
- Drizzle `bytea` custom type mapping (Buffer) details.
- Exact Tailwind/shadcn composition for tables/tabs/timeline consistent with template rules.
- Dockerfile/Coolify + worker plugin wiring to ensure worker starts in production build only once.
