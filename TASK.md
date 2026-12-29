# webhook-inspector — TASK.md

> **For agentic workers:** Read `AGENTS.md` (source of truth) and this file in order. One task = one deliverable + one Gate. Write the failing test first, implement, pass, run the Gate, then tick the task and record real evidence. Do not build Non-goals.

**Goal:** Ship a public, deployed webhook tool that captures exact request bytes, verifies HMAC signatures, forwards with durable exponential-backoff retries, and lets users replay deliveries.

**Architecture:** Public `POST /hooks/{slug}` route inserts delivery + first attempt + queued job in one transaction and returns `202` immediately; a single-replica Postgres `FOR UPDATE SKIP LOCKED` worker performs bounded, SSRF-guarded forwards and schedules retries; oRPC session procedures own management UI.

**Tech Stack:** TanStack Start/Router/Query, React 19, TypeScript strict, oRPC, Drizzle ORM + PostgreSQL 16, better-auth, shadcn/ui (Base UI), Tailwind CSS v4, plain `fetch` forwarding, Vitest + Testing Library + Playwright, Bun.

**Spec:** `AGENTS.md` (archived copy: `docs/superpowers/specs/2026-12-24-webhook-inspector-design.md`).

**Global Constraints:** `bun`/`bunx` only · no Redis, no queue library, no new runtime deps beyond template + `@playwright/test` dev · body ≤1 MB, headers ≤32 KB, forward ≤5s, default 5 attempts with 5000 ms × 4^retryCount, worker poll 1000 ms, stale job 60,000 ms · UUID PKs via `crypto.randomUUID()` · arrow functions only, explicit types, no `any` · context-mocked feature tests · no fabricated metrics · no `.env*` commits · `/healthz` returns `{ ok: true }`.

**Review Focus (highest-risk inputs, each pinned to a task):**

- HMAC over re-encoded body instead of exact raw bytes → TASK-1.2/1.3: known vector + binary payload stored as `bytea` and verified byte-for-byte.
- Inline outbound fetch or unbounded body buffering in ingest → TASK-1.3: global `fetch` not called during ingest; >1 MB returns `413 payload_too_large`.
- SSRF via stored `forwardUrl` changed after endpoint creation → TASK-1.4: re-validate DNS/IP per attempt, block private/link-local/CGNAT/IPv4-mapped IPv6; `ALLOW_PRIVATE_FORWARD` dev-only.
- Retry storms on 3xx/4xx or replay merging with old chains → TASK-1.4/1.5: 302/404 never retried; backoff math + max attempts asserted; replay starts fresh chain with next monotonic attemptNumber.
- Secret leakage in deliveries/API/logs → TASK-1.5/1.6: secret only returned by own `endpoint.get/create/update/rotateSecret`, masked by default in UI, never logged.

## Execution order — Priority (P0 UI sớm → P1 → P2 hoàn thiện)

> **Rule cho AI chạy auto:** làm theo **priority P0 → P1 → P2**, không theo số task tăng dần và không gắn mốc ngày. Ở **P0**, mỗi task chỉ cần happy-path + test chạy được + UI thao tác được; retry/backoff đầy đủ, SSRF guard, error matrix, e2e và README đầy đủ dồn sang **P2**. Không đánh dấu `[x]` cho yêu cầu thuộc P2.

### P0 — Demo slice (priority cao nhất: UI capture + verify + replay)

1. `0.1` foundation (healthz + CI tối thiểu + xoá todo)
2. `0.2` workspace schema + signup provisioning
3. `0.3` app shell + nav (Endpoints)
4. `1.1` schema endpoints/deliveries/forward_attempts/jobs + slug & secret helpers
5. `1.2` HMAC `signPayload` / `verifySignature`
6. `1.3` `POST /hooks/{slug}` happy path: store exact `bytea` body + headers + signature verdict, insert attempt #1 + queued job, return `202` (405/410/413/431/error matrix → P2)
7. `1.4` _*chỉ bounded forward 2xx happy path + worker claim `FOR UPDATE SKIP LOCKED` + hop-by-hop/X-Webhook-* headers_* (SSRF guard, backoff, retry chain, stale reclaim → P2)
8. `1.5` **chỉ `endpoint.create/list/get`, `delivery.list/get`, `delivery.replay` happy path** (rotate/derived filter/pagination/isolation error tests → P2)
9. `1.6` UI: endpoints list + create, endpoint detail (ingest URL + secret masked/reveal + copy), deliveries list, delivery detail Body/Headers/Attempts + Replay button
10. `2.1` `/demo/receiver` + seed rút gọn: demo user, Endpoint A trỏ tới `${APP_URL}/demo/receiver`, 4 deliveries (3 valid/1 invalid, gồm 1 attempt succeeded + 1 retry chain `502 → 200` seeded), Endpoint B không forward
11. `2.3` **chỉ Dockerfile + README tối thiểu (pitch + demo login + curl mẫu) + deploy Coolify**

**P0 Gate:** `bun run lint && bun run test && bun run build` xanh · login demo · xem deliveries + retry chain · bấm Replay thấy attempt mới succeed qua `/demo/receiver` · curl có signature tạo delivery mới · live URL chạy được.

### P1 — Replay & retry chắc chắn

Hoàn thiện `1.4` (SSRF guard per-attempt, backoff `5000 * 4^retryCount`, max attempts, 3xx/4xx permanent, timeout/network retry, stale reclaim) + `1.5` (replay fresh chain, attempt numbering, rotate, derived `forwardStatus` filter) + `1.6` (2s polling, filters, secret rotate UI).

**P1 Gate:** 502 → retry 200 tự động; 404/302 không retry; forward tới localhost/private IP bị chặn; replay vẫn chạy khi chain cũ đang retry.

### P2 — Hoàn thiện theo spec đầy đủ

Bổ sung `1.3` full error matrix + unbounded-body protection + binary preservation test, `1.5` full isolation/pagination tests, `2.1` seed đủ 12 deliveries/2 endpoints, `2.2` Playwright 3 flow, `2.3` README đầy đủ (screenshots, architecture, HMAC signing verified live, measured numbers) + full gate.

---

## Summary

| Phase | Theme                                                | Tasks   | Status |
| ----- | ---------------------------------------------------- | ------- | ------ |
| 0     | Foundation, workspace, shell                         | 0.1–0.3 | 3/3    |
| 1     | Schema, ingest, signature, forwarder/worker, API, UI | 1.1–1.6 | 6/6    |
| 2     | Demo receiver, seed, e2e, deploy, README             | 2.1–2.3 | 3/3    |

Legend: `[ ]` todo, `[~]` in progress, `[x]` done (Gate passed + evidence recorded).

---

## Phase 0 — Foundation

### [x] TASK-0.1 — Project foundation, tooling, health check

- **Depends:** none · **Spec:** AGENTS.md §5, §14
- **Files:** Modify `package.json` (name `webhook-inspector`, add `typecheck`: `tsc --noEmit`, `db:seed`: `bun src/db/seed.ts`, `test:e2e`: `playwright test`), `src/env.ts`, `.env.example`, `src/routes/index.tsx` (short pitch page). Create `.github/workflows/ci.yml` (postgres:16 service), `src/routes/healthz.ts`, `src/lib/health/__test__/health.test.ts`, `playwright.config.ts` (add `@playwright/test` dev dep). Delete `src/features/todo/`, `src/routes/_authenicated/todos/index.tsx`, `src/orpc/router/todo.ts`, `src/orpc/router/__test__/todo.test.ts`, `src/db/schema/todo.ts`; clean todo exports; delete `drizzle/*` and regenerate clean baseline migration.
- **Deliverable:** env validation for `APP_URL`, `WORKER_POLL_MS`, `FORWARD_TIMEOUT_MS`, `RETRY_*`, `ALLOW_PRIVATE_FORWARD`, `MAX_BODY_BYTES`, `STALE_JOB_MS`, `SEED_DEMO_*`; `/healthz` → 200 `{ ok: true }` after `SELECT 1`; CI frozen install/lint/typecheck/test/build; no demo todo.
- **Steps:** [x] failing health test → [x] FAIL → [x] implement + cleanup + CI → [x] `bun run lint && bun run typecheck && bun run test && bun run build` PASS → [x] commit `chore: foundation, healthz and CI` (`00d3443`)
- **Gate:** 4 commands exit 0; `/healthz` ok on local Postgres.
- **Evidence:**
  - RED: `bun run test src/lib/health/__test__/health.test.ts` exited 1: health module did not exist. After implementation, both health tests passed. Environment and context-mocked landing tests also ran RED → GREEN.
  - `bun install --frozen-lockfile` exited 0. `bun run db:generate` produced the four-table auth baseline; `bun run db:migrate` reported `migrations applied successfully!` against the dedicated local PostgreSQL 16 database.
  - Gate (2026-12-25): `bun run lint && bun run typecheck && bun run test && bun run build` exited 0; Vitest reported `7 passed` test files and `27 passed` tests. Vite/Nitro production build completed.
  - Production server on port 3001 with explicit environment: `curl --fail-with-body --include --max-time 10 http://localhost:3001/healthz` returned `HTTP/1.1 200`, `cache-control: no-store`, and `{"ok":true}`.
  - Chromium checks at 1440px and 375px found no horizontal overflow; Sign in navigated to `/login`. 21st UI check reviewed four files with zero findings.
  - Additional formatting check remains non-green for pre-existing formatting in `AGENTS.md`, `opencode.jsonc`, and `TASK.md`; generated files are excluded rather than hand-edited.
  - Cleanup note: removed the empty authenticated layout after its last Todo child was removed (otherwise route generation conflicts with `/`). TASK-0.3 must restore the guard with Endpoints navigation. `.env.example` was updated locally but is intentionally not committed, following the explicit no-`.env*`-commits constraint.

### [x] TASK-0.2 — Workspace schema and signup provisioning

- **Depends:** 0.1 · **Spec:** AGENTS.md §6
- **Files:** Create `src/db/schema/workspace.ts`, `src/lib/workspaces.ts`, `src/db/schema/__test__/workspace.test.ts`; modify `src/db/schema/index.ts`, `relations.ts`, `src/lib/auth/index.ts`; generate migration.
- **Deliverable:** `workspaces(id, ownerUserId unique FK, name, createdAt)` + `getOrCreateWorkspace(userId)` via better-auth signup hook (verify hooks API); all later tables scoped by `workspaceId`.
- **Steps:** [x] failing integration test (signup creates workspace, helper idempotent) → [x] FAIL → [x] implement + migration → [x] PASS → [x] commit `feat(db): workspace isolation` (`53f2721`)
- **Gate:** migration clean; signup hook tested against real DB.
- **Evidence:**
  - RED: `bun run test src/db/schema/__test__/workspace.test.ts` exited 1 because the workspace module did not exist.
  - Migration `0001_calm_romulus.sql` adds a UUID workspace with unique owner FK, `ON DELETE cascade`, and `timestamp with time zone`. `bun run db:migrate` passed on both the local app and dedicated test databases.
  - GREEN: workspace integration test reported `1 passed` file and `4 passed` tests using real PostgreSQL 16 and `auth.api.signUpEmail`: signup provisioning, repeated calls, eight concurrent provisioning calls, and owner-delete cascade.
  - `bun run lint && bun run typecheck && bun run test` exited 0: `8 passed` files, `31 passed` tests.
  - Hook verified against installed Better Auth 1.7.16 declarations/implementation; Context7 served official 1.7.15 documentation. The helper uses the display name `Personal workspace`; no workspace-switching feature is added.
  - Test resets refuse a database whose URL differs from `TEST_DATABASE_URL` or whose name does not end in `_test`; test files run serially.

### [x] TASK-0.3 — App shell and navigation

- **Depends:** 0.2 · **Spec:** AGENTS.md §11
- **Files:** Modify `src/routes/_authenicated/route.tsx` (nav: Endpoints, user/logout), `src/routes/index.tsx` (landing pitch + sign in). Create `src/features/shell/__test__/nav.test.tsx`.
- **Deliverable:** responsive shell with active nav link and outlet; no workspace switcher.
- **Steps:** [x] failing nav test → [x] FAIL → [x] implement → [x] `bun run lint && bun run test && bun run typecheck` PASS → [x] commit `feat(ui): app shell and navigation` (`929a58d`)
- **Gate:** nav test passes; no team/switcher UI.
- **Evidence:**
  - RED: `bun run test src/features/shell/__test__/nav.test.tsx` exited 1 because the shell module did not exist. GREEN: `1 passed` file, `5 passed` tests covering context-driven navigation, current user, sign-out interaction/pending state, inactive link, and the placeholder.
  - Restored the original session guard in the thin authenticated layout. Signed-in visits to `/` redirect to `/endpoints`, including after the existing login/registration flow.
  - Added only an explicitly labelled Endpoints placeholder so the navigation destination exists. TASK-1.6 remains unchecked and must replace it with actual endpoint management.
  - `bun run lint && bun run test && bun run typecheck && bun run build` exited 0: `9 passed` files, `36 passed` tests, and a successful production build.
  - Real Chromium smoke check against the production build: unauthenticated Endpoints redirects to login; registration reaches Endpoints with an active nav link; sign-out returns to login and blocks subsequent protected navigation. At 1440px and 375px, document width equalled viewport width (no horizontal overflow).
  - 21st check reviewed the three shell view files with zero findings. No workspace switcher, teams, or additional product pages were introduced.

---

## Phase 1 — Ingest, verify, forward, replay

### [x] TASK-1.1 — Domain schema + endpoint slug/secret helpers

- **Depends:** 0.2 · **Spec:** AGENTS.md §6
- **Files:** Create `src/db/schema/endpoint.ts`, `delivery.ts`, `forward-attempt.ts`, `job.ts`, `src/lib/endpoints/ids.ts`, `src/lib/endpoints/__test__/ids.test.ts`; modify `src/db/schema/index.ts`, `relations.ts`; generate migration.
- **Deliverable:** `endpoints` (slug 24 base62 unique, `secret` `whsec_`+32 bytes base64url, `forwardUrl` nullable, `active`), `deliveries` (`body bytea`, `bodyText`, `isBinary`, `headers` jsonb, `signatureStatus`, `signatureHeader`, `bodySize`), `forward_attempts` (attemptNumber unique per delivery, `retryCount`, `trigger`, `status`, responseStatus/Snippet/error/durationMs), `jobs` (attemptId unique, status, runAt, lockedAt, lastError); indexes and enums per §6; helpers `generateSlug`, `generateSecret`, `rotateSecret`, `nextAttemptNumber`.
- **Steps:** [x] failing id/schema tests → [x] FAIL → [x] implement + migration → [x] `bun run db:generate && bun run db:migrate && bun run test` PASS → [x] commit `feat(db): endpoints, deliveries, attempts and jobs` (`885e974`)
- **Gate:** migration applies; indexes/unique constraints verified; no secret leakage in helper logs.
- **Evidence:**
  - User approved correcting the signing-secret length typo to 49; the format remains `whsec_` plus 32 random bytes encoded as 43 base64url characters. `AGENTS.md` now reflects that decision.
  - RED: both new suites exited 1 because the ID helper and endpoint schema did not exist.
  - Migration `0002_luxuriant_ghost_rider.sql` applied successfully to the app and test PostgreSQL 16 databases. All four domain tables, enums, cascading FKs, composite indexes, unique slugs, delivery/attempt numbers, and job/attempt uniqueness are present.
  - Real-DB tests round-tripped bytes `00 ff c3 28 0a` through `bytea` without re-encoding, checked cascade deletion and rejected duplicate slugs/attempt numbers/jobs. Index assertions check the required column order, allowing Drizzle's explicit `NULLS LAST`.
  - Gate plus lint/typecheck: `bun run db:generate && bun run db:migrate && bun run lint && bun run typecheck && bun run test` exited 0; `11 passed` files, `55 passed` tests. Generation reported no remaining schema changes.
  - ID tests cover base62 slug format, decoded 32-byte secrets, rotation, numbering bounds, and no console logging.

### [x] TASK-1.2 — HMAC signature verification helpers

- **Depends:** 1.1 · **Spec:** AGENTS.md §7
- **Files:** Create `src/lib/webhooks/signature.ts`, `src/lib/webhooks/__test__/signature.test.ts`.
- **Deliverable:** `signPayload(secret, rawBytes)` → `sha256=<64 lowercase hex>` using HMAC-SHA256 over exact bytes; `verifySignature(secret, rawBytes, header)` → `valid|invalid|missing`; strict `/^sha256=([0-9a-f]{64})$/i`, `crypto.timingSafeEqual`; known test vector asserted.
- **Steps:** [x] failing unit tests (known vector, valid, invalid, missing, malformed, binary payload) → [x] FAIL → [x] implement → [x] PASS → [x] commit `feat(webhooks): HMAC signature verification` (`e14877f`)
- **Gate:** all signature states + constant-time comparison tested.
- **Evidence:**
  - RED: signature suite exited 1 because the implementation module did not exist.
  - GREEN: `bun run test src/lib/webhooks/__test__/signature.test.ts` reported `1 passed` file and `20 passed` tests.
  - Verified signing against RFC 4231 §4.3's published HMAC-SHA256 digest (https://www.rfc-editor.org/rfc/rfc4231.txt, accessed 2026-12-25).
  - Tests cover valid/invalid/missing, uppercase hex/prefix, malformed/truncated/oversized headers and trailing newlines, binary re-encoding rejection, JSON whitespace/line endings, and changed secrets. A spy delegates to the real `timingSafeEqual` and checks both arguments are 32 bytes.
  - `bun run lint && bun run typecheck && bun run test` exited 0: `12 passed` files, `75 passed` tests.

### [x] TASK-1.3 — Public ingest route POST /hooks/{slug}

- **Depends:** 1.2 · **Spec:** AGENTS.md §7
- **Files:** Create `src/routes/hooks/$slug.ts` (TanStack Start server route reading raw body with bounded buffer — verify h3/Nitro API), `src/lib/ingest/handler.ts`, `src/lib/ingest/__test__/handler.test.ts`.
- **Deliverable:** resolve endpoint by slug (404 `endpoint_not_found`), inactive 410 `endpoint_disabled`, non-POST 405 + `Allow: POST`, body >1MB 413 `payload_too_large`, headers >32KB 431 `headers_too_large`, any content type; lowercased headers joined with `", "`, exact `bytea` body + UTF-8 `bodyText`/`isBinary`, signature verdict stored; if `forwardUrl` non-null insert attempt #1 `initial` + queued job in same transaction; return `202 { id }`; never await outbound fetch in handler.
- **Steps:** [x] failing integration tests (all status codes, binary preservation, header normalization, signature verdicts, job creation, global fetch not called during ingest) → [x] FAIL → [x] implement → [x] PASS → [x] commit `feat(ingest): complete protocol errors and bounded Node reads`
- **Gate:** every §7 error code asserted; raw bytes preserved for forwarding.
- **Evidence (P0 progress only; task remains open for deferred P2 errors):**
  - RED: `bun run test src/lib/ingest/__test__/handler.test.ts` exited 1 because the handler module did not exist.
  - GREEN: `8 passed` tests cover signed/unsigned captures, exact body bytes/text, header normalization and duplicate joining, binary data, transactional initial attempt/job creation, declared and streaming 413 limits, unknown slug, and no outbound fetch during ingest.
  - Installed `srvx` 1.0.8 exposes Node bodies lazily (`dist/adapters/node.mjs:437–449`) from a `ReadableStream`, so the handler limits while consuming chunks and cancels oversized streams (`handler.ts`). Remaining §7 matrix (inactive 410, non-POST 405/Allow, 431 header limit) is deferred to P2 and this task is not ticked.
  - `bun run lint && bun run typecheck && bun run test && bun run build` exited 0: `13 passed` files, `83 passed` tests, production build succeeded.
  - Live production server check on port 3001 with local PostgreSQL 16: a signed `POST /hooks/{slug}` returned `202 {"id":"8603f02a-deb7-4cdc-a465-c628aab214f4"}`; the stored row was `POST`, `valid`, 33 bytes/33 body_size, with the exact JSON text and signature header stored. Temporary check row cleaned up.
- **Evidence (full protocol completion, 2026-12-25):**
  - RED: expanded ingest suite reported `10 failed | 11 passed` for missing 405/410/431 branches, PostgreSQL NUL-text rejection, and lost `__proto__` headers. Four additional native-stream tests and both response-close tests also ran RED before their implementation.
  - Route uses `ANY` to reach the shared method check; GET/HEAD/PUT/PATCH/DELETE/OPTIONS return 405 with `Allow: POST`. Inactive endpoints return 410 without consuming the body. Every §7 error is asserted; exact 1MB body and 32KB header boundaries are accepted. Signature preview is capped at 256 without truncating forwarded headers.
  - NUL-containing UTF-8 is represented as binary/base64 because PostgreSQL text rejects NUL; original `bytea` and HMAC remain exact. Header normalization uses a prototype-safe dictionary, then a normal-object copy for Drizzle's entity checks.
  - Real HTTP RED found Node's default 16KB header cap rejected a valid 20KB request before the application. `start` now uses `node --max-http-header-size=65536`, allowing the application to enforce its 32KB limit and JSON error (Node 26 `--help` verified the option/default).
  - Real HTTP RED also found that cancelling srvx's `Readable.toWeb(IncomingMessage)` reset the shared socket before 413 was delivered. The Node adapter now consumes the native stream with `iterator({ destroyOnReturn: false })`, limits accumulated bytes, and pauses rejected input; error responses use `Connection: close` so the response flushes before transport cleanup. Generic Web streams retain cancellation behavior.
  - GREEN: `29 passed` focused tests across ingest/native bounded-body/demo receiver. Production HTTP smoke passed six non-POST methods, 20KB headers → 202, 33KB headers → JSON 431, declared and chunked oversized bodies → JSON 413, inactive → JSON 410, and exact signed binary storage. Temporary user/resources cleaned; server stopped.
  - Gate: `bun run lint && bun run typecheck && bun run test && bun run build` exited 0 with `44 passed` files / `320 passed` tests. Installed TanStack Start handler dispatch/type source verifies `ANY`; installed srvx 1.0.8 `runtime.node.req` and Node 26 stream docs verified the native adapter path (https://nodejs.org/api/stream.html#readableiteratoroptions, accessed 2026-12-25).

### [x] TASK-1.4 — Forwarding helpers, SSRF guard, durable retry worker

- **Depends:** 1.3 · **Spec:** AGENTS.md §8
- **Files:** Create `src/lib/http/guard.ts`, `src/lib/forward/build-headers.ts`, `src/lib/forward/retry.ts`, `src/lib/forward/execute.ts`, `src/lib/forward/worker.ts`, `src/lib/worker/plugin.ts` (startup hook; export `startForwardWorker`/`runForwardOnce`), `src/lib/http/__test__/guard.test.ts`, `src/lib/forward/__test__/*.test.ts`.
- **Deliverable:** `assertSafeForwardUrl` (http/https, no credentials, resolve A/AAAA, block loopback/private/link-local/CGNAT/multicast/unspecified incl. IPv4-mapped IPv6; `ALLOW_PRIVATE_FORWARD` dev bypass; re-check per attempt); hop-by-hop header filtering + `X-Webhook-ID/Attempt/Replay` + `User-Agent`, preserve signature/content-type; `retryDelayMs = RETRY_BASE_DELAY_MS * RETRY_MULTIPLIER^retryCount`; `executeAttempt` (`fetch` with `redirect:"manual"`, `AbortSignal.timeout`, snippet ≤512, 2xx success, 3xx/4xx permanent fail no retry, 5xx/network/timeout retry while `retryCount+1 < RETRY_MAX_ATTEMPTS`); worker stale reclaim (`STALE_JOB_MS`), claim ≤5 with `FOR UPDATE SKIP LOCKED`, in-process single tick flag, catches all errors.
- **Steps:** [x] failing unit + integration tests (all blocked IP ranges, header rules, backoff math, 200/302/404/500/timeout outcomes, retry chain stops, stale reclaim, replay chain) → [x] FAIL → [x] implement → [x] PASS → [x] commit `feat(forward): SSRF guard, retry policy and worker`
- **Gate:** no redirects followed; 4xx never retried; at-least-once documented and X-Webhook-ID added.
- **Evidence (P0 progress only; task remains open for deferred P1/P2 requirements):**
  - RED: both new forward suites exited 1 because the modules did not exist.
  - GREEN: `9 passed` tests in `build-headers.test.ts` and `worker.test.ts`: all hop-by-hop/request-specific removals, spoofed `X-Webhook-*` replacement, replay flag, original signature/content-type retention, exact binary body forwarding, bounded response snippet (512 chars), 2xx attempt/job completion, max 5 claims per tick, `FOR UPDATE SKIP LOCKED` skipping a row locked by another DB transaction, and disabled/null-forwardUrl permanent failure with no fetch.
  - Full checks: `bun run lint && bun run typecheck && bun run test && bun run build` exited 0: `15 passed` files, `92 passed` tests. Production bundle includes Nitro `definePlugin` startup and close-hook shutdown; built server starts the worker.
  - Live production build check on port 3001 with a temporary localhost receiver: signed ingest returned 202; the worker claimed the queued job and stored attempt #1 `succeeded`, HTTP `200`, snippet `{"ok":true}`, recorded duration/timestamps; job `done`. Receiver confirmed exact JSON body, `X-Webhook-ID`, `X-Webhook-Attempt: 1`, `X-Webhook-Replay: false`, User-Agent `webhook-inspector/1.0`, retained signature and content type. Temporary endpoint/receiver cleaned up.
  - Still deferred to P1/P2: SSRF URL resolution guard, 5xx/network/timeout retries and backoff/max attempts, stale-running reclaim, complete redirect/permanent outcome coverage, replay root resolution for retry chains, at-least-once docs. Current non-2xx handling is provisional and does not satisfy the final retry contract.
  - Note: tests assert the headers passed into `fetch` exclude removed hop-by-hop names; Node's fetch still generates its own transport headers (`host`, `connection`, default accept headers) on the wire.
- **Evidence (P1 hardening appended; task checkbox waits for README at-least-once documentation):**
  - Added `src/lib/http/guard.ts` per-attempt URL/DNS/IP classification, `src/lib/forward/retry.ts` exact backoff/max attempts, retry scheduling, stale reclaim, replay-chain id and reconnect-safe monotonic numbering. Guard/test coverage: **75 unit tests** across guard/retry (all IPv4/IPv6 private/reserved/mapped ranges, credentials/protocol rejection, mixed DNS answers, injected resolver, `ALLOW_PRIVATE_FORWARD` bypass, exact 5000/20000/80000/320000 delays).
  - Worker suite: **22 real-Postgres tests** including 502→retry schedule 5000ms then 200 success, 302/404/400 permanent no-retry, timeout/network retries, full 5-attempt cap with `5000*4^n` delays, per-attempt SSRF block/invalid without fetch, stale-job reclaim vs fresh skip, replay metadata true for retry chains, interleaved replay numbering (`1,2,3,4`) with independent chain headers, `FOR UPDATE SKIP LOCKED`, max 5 claims, overlapping tick guard.
  - Schema migration `0003_busy_northstar.sql` adds non-null `forward_attempts.chain_id` backfilled with existing attempt id for local seeded rows; app always sets root chainId=root id and retries inherit, allowing correct `X-Webhook-Replay` with concurrent replay chains. Migration applied to app/test DBs.
  - Focused validation after migration: `bun run lint && bun run typecheck && bun run test src/lib/http/__test__ src/lib/forward/__test__ src/lib/ingest/__test__ src/db/schema/__test__ src/db/__test__ src/orpc/router/__test__` exited 0 with `10 passed` files and `131 passed` tests.
  - Resumed-session Gate (2026-12-25): `bun run lint && bun run typecheck && bun run test && bun run build` exited 0; Vitest reported `38 passed` files and `256 passed` tests. `git diff --check` passed; `bun run db:generate` reported `No schema changes, nothing to migrate`.
  - `TASK-1.4` Gate docs: README now documents at-least-once forwarding, `X-Webhook-ID` receiver deduplication, stale-job reclaim, single-replica in-process worker, no horizontal scaling, SSRF/DNS-rebinding limitation, no redirects and retry semantics. The earlier evidence lines above are historical milestones; all Gate requirements are now met.
- **Evidence:**

### [x] TASK-1.5 — Session oRPC procedures and replay

- **Depends:** 1.4 · **Spec:** AGENTS.md §9, §10
- **Files:** Create `src/orpc/router/endpoint.ts`, `src/orpc/router/delivery.ts`, `src/orpc/router/__test__/endpoint.test.ts`, `delivery.test.ts`; register routers.
- **Deliverable:** `endpoint.list/get/create/update/rotateSecret/delete`; `delivery.list({endpointId,page,limit,signatureStatus?,forwardStatus?,q?})` with derived latest-attempt status; `delivery.get` (bodyText or bodyBase64 when binary, headers, attempts); `delivery.replay({deliveryId})` requiring active endpoint + `forwardUrl` (else `409 endpoint_unavailable` / `400 forward_url_missing`), creating new attempt chain `trigger replay`, `retryCount 0`, next attemptNumber + queued job; workspace isolation 404; secret returned only in own `endpoint.get/create/update/rotateSecret`.
- **Steps:** [x] failing integration tests (CRUD, rotate, derived filter, pagination, replay numbering, cross-workspace 404) → [x] FAIL → [x] implement → [x] PASS → [x] commit `feat(api): endpoint management and delivery filters`
- **Gate:** replay works while prior chain is retrying; numbering monotonic and unique.
- **Evidence (P0 progress only; task remains open for deferred update/rotate/delete/filter/isolation tests):**
  - RED: both router suites failed because `router.endpoint` was undefined.
  - GREEN: `bun run test src/orpc/router/__test__/endpoint.test.ts src/orpc/router/__test__/delivery.test.ts` reported `11 passed` tests using real PostgreSQL 16 and real Better Auth session cookies through `createRouterClient`.
  - Covers endpoint create/list/get happy paths, validation of name/forward URL, secret-free list rows, paginated delivery listing ordered by `receivedAt desc, id desc` with latest-attempt derived forward status and HTTP status, delivery detail text/binary bodies and ordered attempts, endpoint summary without secret, and replay creating fresh `replay` attempts numbered 2 then 3 with queued jobs.
  - `bun run lint && bun run typecheck && bun run test` exited 0: `17 passed` files, `103 passed` tests.
  - P0-only API: `endpoint.update/rotateSecret/delete`, delivery `signatureStatus/forwardStatus/q` filters, cross-workspace isolation error tests, and "replay while previous chain retrying" coverage remain deferred to P1/P2. Workspace scoping is implemented in queries from the start; secret is omitted from list/delivery responses.
- **Evidence (full API completion, 2026-12-25):**
  - RED: expanded real-Postgres router suites reported `14 failed | 19 passed`; missing endpoint mutations and ignored delivery filters/validation caused the expected failures. Existing replay eligibility, concurrency, and isolation checks passed without changing replay behavior.
  - User selected delivery `q` matching case-insensitive substrings of delivery IDs or UTF-8 body text; `%`, `_`, and backslash are literal search characters. Signature, latest-attempt forward status, and text filters run in SQL before both counting and pagination. Null target or no attempts yields `not_forwarded`.
  - Added workspace-scoped update/active toggle, rotation, and cascade delete. Rotation tests prove old signatures become invalid only for new ingests, existing verdicts stay unchanged, and secrets are not logged or included in list/delivery responses. All management operations return 404 for foreign/missing resources; unauthenticated access returns 401.
  - Added regression tests after observing that Drizzle 0.45.4 strips table qualification in top-level SQL projections (`pg-core/dialect.js:140–165`): correlated endpoint counts and latest-attempt metadata now use nested query builders. Both count and empty-update regressions ran RED → GREEN.
  - GREEN: focused router suites `2 passed` files / `35 passed` tests, including six simultaneous replay requests with unique numbers `2..7`, actual API replay succeeding while an older chain waits/retries, and independent `X-Webhook-Replay` metadata.
  - Gate: `bun run lint && bun run typecheck && bun run test` exited 0 with `38 passed` files / `280 passed` tests. Context7 documentation was current but not version-matched to 0.45.4; all used builder APIs already exist in the repo and were validated against installed Drizzle and real Postgres.

### [x] TASK-1.6 — Endpoints, deliveries and attempts UI

- **Depends:** 1.5, 0.3 · **Spec:** AGENTS.md §11
- **Files:** Create `src/routes/_authenicated/endpoints/index.tsx`, `endpoints/$endpointId/index.tsx`, `endpoints/$endpointId/deliveries/$deliveryId.tsx`, `src/features/endpoint/`, `src/features/delivery/` (context/components/modals/`__test__/`).
- **Deliverable:** endpoints list + create modal + link to detail; detail with copyable ingest URL, masked secret reveal/copy, rotate active toggle, edit/delete, deliveries table with URL filters (`signatureStatus`, `forwardStatus`, `page`) and 2s polling; delivery detail with Body (pretty JSON/raw/binary note + copy), Headers table, Attempts timeline (status/HTTP/duration/error/snippet), Replay button disabled when no forwardUrl; 2s polling while attempts pending/running.
- **Steps:** [x] failing component tests (filters, secret reveal, body tabs, attempts timeline, replay disabled/enabled) → [x] FAIL → [x] implement → [x] `bun run lint && bun run test && bun run typecheck` PASS → [x] commit `feat(ui): endpoint controls and delivery filters`
- **Gate:** context-mocked tests cover loading/empty/error/loaded + interactions; secret masked by default.
- **Evidence (P0 progress only; task remains open for deferred filters, rotates, edit/delete and full polling tests):**
  - Implemented endpoint list/create and endpoint detail with ingest URL copy, masked secret reveal/copy, embedded paginated deliveries table, and delivery detail with summary cards, Body/Headers/Attempts tabs, replay action and disabled explanation. Added polling intervals (2s for deliveries; 2s while attempts are pending/running).
  - Added shadcn Base UI primitives `dialog`, `tabs`, `textarea`, `skeleton`; added shared `CopyButton` and status badges. No dependency additions were required.
  - Component tests use context spies/repositories in `src/features/endpoint/__test__/` and `src/features/delivery/__test__/` plus shared/lib tests; cover loading/error/empty/loaded states, validation, clipboard/reveal behavior, replay enabled/disabled/pending, tabs, headers/body/attempts rendering and pagination handlers.
  - Full Gate evidence: `bun run lint && bun run typecheck && bun run test` exited 0 with `34 passed` files and `160 passed` tests; production `bun run build` succeeded.
  - Production Chromium smoke passed: register → create endpoint → reveal secret → signed POST returned 202 → Valid delivery visible via polling → detail Body/Headers/Attempts/Replay disabled hint verified. No horizontal overflow at 1440px or 375px; screenshots captured under ignored `.superpowers/sdd/TASK/` scratch.
  - Temporary smoke users/endpoints/deliveries cleaned from local DB. `src/db/index.ts` now keeps isomorphic UI-test imports inert without exposing server env to the browser.
  - Still deferred to P1/P2: endpoint edit/active toggle/rotate/delete UI + API, delivery list filters (`signatureStatus`/`forwardStatus`/`q`) UI+API, curl empty-state hint, full polling/e2e assertions. No task checkbox ticked.
- **Evidence (full UI completion, 2026-12-25):**
  - RED: expanded endpoint UI suite reported 3 missing component modules and 5 expected failures for edit/rotate masking/filter/empty-state/page assembly behavior. Context-mocked tests were written before the controls, confirmation dialogs, filter toolbar, and shared create/edit form.
  - Added endpoint active switch, edit/delete actions, cascade-delete and secret-rotation confirmations, and post-rotation remasking. Queries/mutations/dialog state remain in the feature context. Create/edit use one form implementation with context adapters; no new dependency or unrelated design asset.
  - Endpoint search and delivery ID/body search debounce 500ms; signature/forward/page-size filters and pagination stay in the URL and participate in loader/query keys. Tests assert timer cancellation on reset, browser-history values, page reset/filter preservation, mutation invalidation, and polling only while detail attempts are pending/running.
  - Empty state has a copyable unsigned curl without secrets. Browser regression ran RED for long name/URL overflow (1440px viewport, document 1499px); after wrapping long tokens and moving the empty hint outside the table scroller, Chromium passed at 1440px and 375px with document width equal to viewport and the complete empty hint visible.
  - Production Chromium smoke passed create → edit → disable/enable → reveal → cancel rotation → confirm rotation/remask → URL filters/search/reset → cascade delete. Temporary endpoints were cleaned; server stopped. Screenshots and repeatable smoke script remain in ignored `.superpowers/sdd/TASK/`.
  - Focused UI checks: `18 passed` files / `64 passed` tests. Final `bun run lint && bun run typecheck && bun run test && bun run build` exited 0: `43 passed` files / `302 passed` tests; production build succeeded.
  - 21st MCP check reviewed all 8 changed view files: 0 errors, 2 autofocus warnings. Retained intentional focus on the first input and Cancel inside user-opened modal dialogs. Searches for table filters/confirmation references did not require replacing existing primitives. TanStack's installed search-params skill and live Playwright docs were consulted.
  - Extra `bun run check` is not green: only the pre-existing `opencode.jsonc` formatting is reported. No unrelated configuration rewrite was made. Three full critical-flow Playwright specs remain TASK-2.2.

---

## Phase 2 — Demo, e2e, deploy, README

### [x] TASK-2.1 — Demo receiver route and seed data

- **Depends:** 1.6 · **Spec:** AGENTS.md §9, §12
- **Files:** Create `src/routes/demo/receiver.ts`, `src/db/seed.ts`, `src/db/__test__/seed.test.ts`.
- **Deliverable:** public `POST/GET /demo/receiver` returning `200 { ok:true, method, receivedAt, contentType, bodySize, body, headerCount }` (no DB writes, demo only); idempotent seed creating demo user/workspace, Endpoint A forwarding to `${APP_URL}/demo/receiver` and Endpoint B without forwardUrl, 12 deliveries (10 on A with 7 valid / 2 invalid / 1 missing signatures; attempts: success 200, `502 → retry 200` chain, permanent 404, others finished 200; no pending jobs), 2 deliveries on B (no attempts); secrets printed once.
- **Steps:** [x] failing idempotency/consistency test (no pending jobs, retry chain invariant, valid signature against seeded secret) → [x] FAIL → [x] implement → [x] `bun run db:seed && bun run db:seed && bun run test` PASS → [x] commit `feat(seed): demo receiver and deliveries` (`d931e41`)
- **Gate:** seed twice creates no duplicates; worker has no queued jobs after seed; all seeded signature verdicts recompute correctly.
- **Evidence:**
  - RED: both new suites exited 1 because the seed and receiver modules did not exist. Receiver suite then ran under node environment so server env validation is never evaluated in jsdom.
  - GREEN: receiver tests cover GET empty body, POST JSON parsed body, non-JSON text truncated to 2000 chars, exact body size and header count; seed integration tests cover real auth signup/workspace provisioning, verified user, 2 endpoints, 12 deliveries (7 valid/2 invalid/1 missing on Demo endpoint; mixed on No forward target), 11 finished attempts, 502→retry 200 chain, permanent 404, no pending/running attempts and zero jobs.
  - Signature verdicts for every seeded delivery recompute via `verifySignature(endpoint.secret, body, signatureHeader)`; headers contain matching signature for valid/invalid and omit it for missing. Both endpoint secrets are printed once during first seed only.
  - Gate run: `bun run db:seed` first created demo data and printed secrets once; second invocation logged `Demo data already exists; seed skipped.` PostgreSQL count check: endpoints 2, deliveries 12, attempts 11, queued_jobs 0, unfinished_attempts 0.
  - Full suite after implementation: `bun run test` exited 0 with `36 passed` files and `164 passed` tests; lint/typecheck passed; production build succeeded. Live production route check returned 200 JSON for GET and POST `/demo/receiver` with parsed body and metadata.
  - `src/lib/http/bounded-body.ts` extracted shared streamed body cap for ingest and demo receiver. CLI entry guard prevents seeding on module import.

### [x] TASK-2.2 — Playwright e2e for the 3 critical flows

- **Depends:** 2.1 · **Spec:** AGENTS.md §13
- **Files:** Create `e2e/inspect.spec.ts`, `e2e/replay.spec.ts`, `e2e/create-endpoint.spec.ts`; extend `playwright.config.ts`.
- **Deliverable:** (1) login → Demo endpoint → filter valid signatures → open failed 404 delivery → Attempts shows error; (2) replay a delivery on Demo endpoint → new attempt appears and succeeds against `/demo/receiver`; (3) create endpoint → POST via Playwright `request` to `/hooks/{slug}` with valid `X-Webhook-Signature` → delivery appears with Body/Headers/valid badge. Seeded test DB, worker running on test server, reset per run.
- **Steps:** [x] write e2e specs → [x] `bun run build && bun run test:e2e` (FAIL until fixed) → [x] fix → [x] PASS → [x] commit `test(e2e): inspect, replay and ingest flows`
- **Gate:** all 3 specs pass against production build with real HMAC and worker.
- **Evidence:**
  - RED: initial run failed because webServer had no valid auth env and the test DB was not seeded/reset. First configured run passed replay but exposed two e2e selector assumptions: create navigation retains `page=1&limit=20`, and the old endpoint table can briefly remain during route transition. Specs now allow query strings and scope badges to the delivery summary while waiting for the new heading.
  - Added `e2e/config.ts`, `e2e/global-setup.ts`, and updated `playwright.config.ts`: only `_test` DB URLs are accepted; `db:migrate`, truncate user cascade, and `db:seed` run against the test DB before each run; demo credentials/auth secret are test-only; `ALLOW_PRIVATE_FORWARD=true` lets the worker reach only the bound local demo receiver; server uses the new Node 64KB transport header cap.
  - Specs cover: (1) demo login → Demo endpoint → signature=valid gives 7 rows → open permanent 404 → Attempts shows `http_404`; (2) open succeeded delivery → Replay increases attempt count → newest Replay attempt reaches Succeeded/HTTP 200 against `/demo/receiver`; (3) create endpoint in UI → real request fixture checks 405/Allow, unknown 404, 33KB→431, 20KB accepted, 1MB+→413 → signed HMAC request stored `202` → appears and opens → Body JSON, Headers with marker/signature, valid badge, secret absent, no-forward replay hint/disabled, no horizontal overflow at 1440/375.
  - Gate: `bunx prettier --write e2e playwright.config.ts && bun run lint && bun run typecheck && bun run build && bun run test:e2e` exited 0. Playwright reported `3 passed (19.6s)` across create-endpoint, inspect, and replay; server logged the worker startup and graceful shutdown. Replay and create flows completed end-to-end against the production build.

### [x] TASK-2.3 — Deployment artifacts, README, LICENSE, final gate

- **Depends:** 2.2 · **Spec:** AGENTS.md §14, §15
- **Files:** Create `Dockerfile`, `README.md`, `LICENSE` (MIT); complete `.env.example`; set GitHub description/topics when remote exists.
- **Deliverable:** Dockerfile for `.output/server/index.mjs`; Coolify single-replica + Postgres 16 notes (in-process worker, no horizontal scaling in MVP); README with pitch, live URL, demo login, screenshots (delivery detail with retry chain + replay), architecture diagram, `curl` + HMAC signing example verified against live, local setup, env table, test commands, **measured numbers only**, design decisions (Postgres queue, bytea raw body, at-least-once, no redirects, SSRF), and non-goals.
- **Steps:** [x] write docs/Coolify files → [x] full gate `bun run lint && bun run typecheck && bun run test && bun run build && bun run test:e2e` → [x] deploy + verify live `curl` signature → [x] record measured numbers → [x] commit `docs: README, Dockerfile, license and measured gate results`
- **Gate:** full gate exit 0; live HMAC `curl` produces valid delivery; README numbers match real runs.
- **Evidence:**
  - Artifacts: multi-stage `Dockerfile` (Bun 1.4.5 builder with `NITRO_PRESET=node-server`; Node 26 runtime + Bun for migrations/seeding), `.dockerignore`, MIT `LICENSE`, README with live URL, demo login, two real captured screenshots in `docs/screenshots/` (retry chain and post-replay success), Mermaid architecture, design decisions/limitations, env table, local/Docker/Coolify setup, test commands, and measured results. `.env.example` remains updated locally but uncommitted per the explicit no-`.env*`-commit rule; README documents every variable.
  - Docker build RED/GREEN: first image built but runtime failed `ReferenceError: Bun is not defined` because Nitro auto-selected `bun` preset inside `oven/bun`. Added `ENV NITRO_PRESET=node-server`; rebuilt image, ran migrations in container, Node server started with `--max-http-header-size=65536`, `/healthz` returned `{"ok":true}` and `/` returned HTTP 200. Runtime image size after adding curl: `1.08GB`.
  - Local README curl verification: both the OpenSSL/xxd and Node HMAC examples returned `202` and stored `valid` 17-byte `{"hello":"world"}` deliveries. Temporary local server stopped.
  - Publish: created public GitHub repository `thanhhuy44/webhook-inspector`, pushed `main` and `feat/webhook-inspector-mvp` at `12c3aad`, set description/topics/homepage (`https://webhook-inspector.filixer.uk`). Both CI runs (`51769918094` main, `51769919602` feature) completed `success` (lint, typecheck, 320 tests, build in about 1m48s).
  - Coolify: project `Webhook Inspector` (`auzjtc4m9mgt7jntymwpfko6`), Postgres 16 resource `webhook-inspector-db` (`4bb4arfotexpbqchhvi7pxps`), app `webhook-inspector` (`88nnz1rlkcikdn4c7nzqr9fl`) built from GitHub `main` with Dockerfile, port 3000, `/healthz`, `pre_deployment_command = bun run db:migrate`, domain `http://webhook-inspector.filixer.uk` behind Cloudflare HTTPS. First deployment `mlzit7tlbkmtatz06xlfqhte` finished successfully; first deployment skipped pre-deploy migrate (no old container), so ran `bun run db:migrate` and `bun run db:seed` once in the container. Live DB check after seed: endpoints 2, deliveries 12, attempts 11, queued jobs 0.
  - Healthcheck RED/GREEN: enabling Coolify healthcheck made redeploy `yivzdtyd1hzpbjuwr95gvqky` fail because `node:26-slim` has no `curl` or `wget`; Coolify rolled back to the old container. Added `curl` to the runtime image, rebuilt and re-verified the local image/healthz, pushed `24c49f7`, and redeployed (`r47zm6h57c9m7cfltphbpefh`). Final deployment log shows `Executing pre-deployment command`, healthcheck `healthy`, and Coolify status `running:healthy`; live health after redeploy returns `{"ok":true}`, container logs show Node listening with no worker errors, and DB counts are endpoints 2, deliveries 14, attempts 14, queued 0 (seed plus live curl/replay verification).
  - Live verification: `GET https://webhook-inspector.filixer.uk/healthz` returned HTTP 200 `{"ok":true}`. Both README curl signing forms against the live Demo endpoint returned `202` with delivery IDs and stored `valid` `{"hello":"world"}`. Headless Chromium against live production logged in with the demo account, opened the seeded `502 → 200` retry chain (`http_502` + Attempt #2 Succeeded), clicked Replay, and observed Attempt #3 `Replay` Succeeded HTTP 200 against `https://webhook-inspector.filixer.uk/demo/receiver` while `ALLOW_PRIVATE_FORWARD=false` (SSRF guard active).
  - Review fixes (Important): whole-branch review found the 32KB header check counted merged Fetch headers (undercounting duplicated header lines) and OpenAPI `onError` logged full Drizzle errors containing bound query params/secrets. Added raw `req.rawHeaders` accounting (test with 6000 duplicate lines RED→GREEN 431) and sanitized logger `safeErrorLabel`/`logOpenApiError` that only emits safe error name/code (test proves secret/bound params absent; RED→GREEN). Focused checks after fixes: 2 files / 24 tests, lint/typecheck pass. Minor findings deferred to ledger: SSR/client origin mismatch in empty curl hint, and unbounded DNS lookup timeout in SSRF guard.
  - Full local Gate after review fixes: `bun run lint && bun run typecheck && bun run test && bun run build && bun run test:e2e` exited 0; Vitest `45 passed` files / `323 passed` tests; Playwright `3 passed (19.4s)` on the production build. `bun run check` still reports only pre-existing `opencode.jsonc` formatting. Measured numbers in README match these runs.
  - Final deployment after review: commits `a27ef90` + `2319165` pushed; Coolify deploy `hgvo0ghznk8fdpvthth3pmjp` from `2319165` finished with pre-deployment migrate and healthcheck healthy, app status `running:healthy`. Post-deploy live checks: `/healthz` → `{"ok":true}`, README OpenSSL curl → `202` valid delivery, headless Chromium login + seeded `502 → 200` chain + Replay Attempt #4 Succeeded 200 against public `/demo/receiver` with `ALLOW_PRIVATE_FORWARD=false`. Final CI runs `51772786911` (main) and `51772790340` (feature) succeeded.

---

## Phase 3 — UI refresh

### [x] TASK-3.1 — Deep Purple UI refresh

- **Depends:** 2.3 · **Spec:** AGENTS.md §11
- **Files:** `src/components/`, `src/features/auth/`, `src/features/delivery/`, `src/features/endpoint/`, `src/features/home/`, `src/features/shell/`, `src/routes/__root.tsx` and their tests.
- **Deliverable:** Deep Purple palette/theme toggle (committed in `3f14b02`), refreshed landing/auth/shell/endpoint/delivery UI with accessible responsive controls and keyboard navigation.
- **Gate:** lint, typecheck, unit/integration tests, production build, Playwright 3 flows, Chromium responsive/theme/a11y smoke, and 21st check all pass.
- **Evidence:**
  - `bun run lint` exited 0; `bun run typecheck` exited 0; `bun run test` passed 48 files / 332 tests against isolated Postgres.
  - `bun run build` exited 0; `.output/server/index.mjs` SHA256 `565f105468204dcd2fb9e9bd8d0e9cd5d2123d74676f9861d2b47ef25b663d05`; emitted `styles-D51wEki5.css` SHA256 `df2a3ef1055351f15681ebf31301086230e643bbeaba0d0159efdf32f898b9ef`.
  - Targeted Prettier passed (excluding ignored UI primitives); `git diff --check` clean.
  - Frozen Playwright `bun run test:e2e -- --reporter=list`: 3 passed (20.7s) covering inspect/replay/create.
  - Chromium smoke: no document overflow at 390/1440 across main screens; theme persists and honors system; keyboard mobile menu works; focus visible; no hydration diagnostics.
  - 21st check: 0 errors, advisory warnings only.
  - No code changes made during this docs-only evidence append; ignored spec/plan docs remain untracked, no `.env`, lockfile or dependency changes.
