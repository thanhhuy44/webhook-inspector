# Webhook Inspector

Capture, HMAC-verify, inspect, forward with durable retries, and replay webhooks.

[Live demo](https://webhook-inspector.filixer.uk) · [GitHub](https://github.com/thanhhuy44/webhook-inspector) · [MIT License](LICENSE)

Webhook Inspector gives each workspace endpoints with an unguessable ingest URL
and an HMAC signing secret. A `POST` to `/hooks/{slug}` stores the exact request
bytes, headers, and signature verdict in PostgreSQL, queues the first forwarding
attempt in the same transaction, and returns `202` immediately. A background
worker makes SSRF-checked outbound attempts with bounded timeouts, exponential
backoff, and durable retries. The UI shows deliveries, pretty JSON bodies,
headers, and the full attempt timeline, with a Replay button that starts a fresh
attempt chain.

## Live demo

- URL: <https://webhook-inspector.filixer.uk>
- Email: `demo@webhook-inspector.local`
- Password: `demo-password-2027`

The seeded `Demo endpoint` forwards to the built-in `/demo/receiver` route. Open
a delivery, select **Attempts**, and click **Replay delivery** to see a new
attempt chain succeed against the receiver. The seeded `No forward target`
endpoint shows capture without forwarding and the disabled Replay hint.

Try the public ingest endpoint yourself with the curl example below using the
endpoint's ingest path and signing secret from the UI.

## Screenshots

Delivery detail showing an initial `502` failure followed by a successful retry:

![Delivery detail with Attempt #1 Failed 502 and Attempt #2 Retry Succeeded 200](docs/screenshots/delivery-retry-chain.png)

The same delivery after clicking Replay — a fresh `Replay` chain (`Attempt #3`)
succeeds against `/demo/receiver`:

![Delivery detail after replay with Attempt #3 Replay Succeeded 200](docs/screenshots/delivery-replay-success.png)

## Features

- **Workspace isolation** — email/password auth with one personal workspace per
  user; cross-workspace resources return `404`.
- **Endpoint management** — create, edit, enable/disable, rotate signing secret,
  and delete (cascades deliveries, attempts, and jobs).
- **Exact-byte ingest** — raw request bytes stored in `bytea`, HMAC-SHA256 verified
  over those bytes (not re-serialized JSON), headers normalized to lowercase and
  duplicates joined with `, `.
- **Bounded protocol** — streaming 1 MB body cap (`413 payload_too_large`), 32 KB
  header cap (`431 headers_too_large`), non-POST `405` with `Allow: POST`,
  disabled endpoints `410`, unknown slugs `404`.
- **Durable forwarding queue** — PostgreSQL jobs claimed with
  `FOR UPDATE SKIP LOCKED`, stale running jobs reclaimed after `STALE_JOB_MS`,
  per-attempt SSRF validation, no redirects, 5 s timeout, every outbound request
  recorded as its own attempt.
- **Retry policy** — `2xx` succeeds; `3xx`/`4xx` fail permanently; `5xx`,
  timeout, and network errors retry with `RETRY_BASE_DELAY_MS ×
RETRY_MULTIPLIER^retryCount` until `RETRY_MAX_ATTEMPTS`.
- **Replay** — starts a new chain (`trigger: replay`, `retryCount = 0`, next
  monotonic attempt number) and works even while an older chain is still
  retrying. Requires an active endpoint with a forward URL (`409
endpoint_unavailable` or `400 forward_url_missing`).
- **Inspection UI** — endpoint list/search, endpoint detail with copy controls,
  masked secret reveal, active switch, edit/delete/rotate confirmations,
  deliveries table with URL filters (`signatureStatus`, `forwardStatus`, `q`,
  `page`, `limit`), 2 s polling, pretty JSON/text/binary body panel, headers
  table, attempts timeline, and replay controls.
- **Ops** — `/healthz` checks PostgreSQL, Dockerfile, Coolify deploy notes, CI
  workflow, MIT license, and seed/demo receiver.

## Architecture

```mermaid
flowchart LR
  sender[Sender / curl] -->|POST /hooks/:slug</br>X-Webhook-Signature| ingest[TanStack Start ingest route]
  ingest -->|one transaction:</br>delivery + attempt #1 + queued job| pg[(PostgreSQL 16)]
  worker[In-process worker</br>FOR UPDATE SKIP LOCKED] -->|claim due jobs / reclaim stale| pg
  worker -->|SSRF check, 5s timeout, no redirects</br>X-Webhook-ID / Attempt / Replay| target[forwardUrl]
  ui[Endpoints & deliveries UI</br>TanStack Router + Query] -->|oRPC session procedures| api[oRPC router]
  api --> pg
  ui -.->|poll every 2s while visible / pending| api
  target -.->|response snippet + status| worker
  worker -->|attempt outcome, retry attempt + job| pg
```

The ingest route resolves the slug, validates method and limits, verifies the
signature against the current endpoint secret, and writes the delivery plus the
initial attempt and queued job in one database transaction. It never performs
outbound requests inline. A single in-process worker polls PostgreSQL, reclaims
stale locked jobs, validates `forwardUrl` with DNS/IP checks on every attempt,
forwards the stored body and filtered headers, records the outcome, and schedules
the next retry when applicable.

## Design decisions

- **PostgreSQL is the queue.** There is no Redis or queue library. Jobs live in
  `jobs` with `FOR UPDATE SKIP LOCKED`, due times, stale-lock recovery, and
  transactionally linked attempt rows. The worker runs inside the Node server
  process.
- **Single replica in MVP.** The worker is in-process, so deploy one application
  replica. Horizontal scaling / multiple worker replicas is intentionally out of
  scope for this MVP.
- **At-least-once forwarding.** A crash after an outbound send but before the
  attempt/job transaction commits can cause a duplicate send when the stale job
  is reclaimed. Receivers should deduplicate using `X-Webhook-ID` (and can inspect
  `X-Webhook-Attempt` / `X-Webhook-Replay`). This tradeoff is documented rather
  than claiming exactly-once delivery.
- **Exact raw bytes.** Bodies are stored as PostgreSQL `bytea` and HMAC
  verification uses those bytes. UTF-8 text is kept for display when valid;
  invalid UTF-8 or text containing NUL is exposed as base64 (`isBinary`) so the
  original bytes are never altered. Headers are stored lowercased with duplicates
  joined by `, `; the signature verdict is computed at ingest against the current
  secret and remains fixed for the stored delivery.
- **No redirect following and permanent 3xx/4xx.** Forward requests use
  `redirect: "manual"`; `3xx` and `4xx` are not retried. `5xx`, network errors,
  and timeouts schedule retries with exact exponential backoff until the attempt
  cap.
- **SSRF guard on every attempt.** The guard validates `http`/`https` URLs without
  credentials, resolves all A/AAAA records, and blocks loopback, private,
  link-local, CGNAT, multicast, unspecified, reserved, and IPv4-mapped IPv6
  ranges. It re-runs on every attempt so a changed `forwardUrl` is checked at
  send time. Any port is allowed. `ALLOW_PRIVATE_FORWARD=true` is a local
  development/test bypass only and defaults to `false`.
- **DNS rebinding limitation.** Pre-resolve validation plus `fetch` can still
  re-resolve between the check and the actual connection; full rebinding
  prevention would require binding the validated IP in the HTTP client, which is
  a documented MVP limitation.
- **Replay chains.** `forward_attempts.chain_id` groups retries with their root
  attempt so `X-Webhook-Replay` stays correct even when a replay is queued while
  an older chain is retrying. Attempt numbers are monotonic per delivery and
  serialized by a row lock on the delivery.
- **Secrets.** Each endpoint has a 49-character signing secret (`whsec_` + 32
  random bytes base64url). Secrets are returned only to the owning workspace on
  endpoint get/create/update/rotate and are never included in endpoint lists,
  delivery payloads, or delivery details. Rotation affects future ingest verdicts;
  stored deliveries keep their verdict. The UI masks secrets by default and
  re-masks after rotation.
- **HTTP transport limits.** Node's default header parser limit is 16 KB, lower
  than the application's 32 KB cap. The start script raises the transport parser
  limit with `node --max-http-header-size=65536` so requests between 16 KB and
  32 KB reach the app and requests over 32 KB get the application's JSON `431`.
  Oversized bodies are read natively with a bounded iterator and rejected with a
  `Connection: close` response so the error response can flush safely.
- **No redirects, notifications, routing rules, scheduling, teams, or billing.**
  Non-goals from the design remain out of scope.

## Tech stack

TanStack Start + TanStack Router + TanStack Query, React 19, TypeScript strict,
oRPC, Drizzle ORM + PostgreSQL 16, better-auth, shadcn/ui (Base UI, `base-nova`),
Tailwind CSS v4, react-hook-form + Zod, Vitest + Testing Library, Playwright,
Bun 1.4.5, Node 26.

## Local setup

Requirements: Bun 1.4.5, Node 26, PostgreSQL 16 (or Docker), and Chromium via
Playwright only if you want to run e2e tests.

```bash
bun install --frozen-lockfile

# PostgreSQL 16 on loopback port 55434 (matches the example env below)
docker run -d --name webhook-inspector-postgres \
  -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=webhook_inspector \
  -p 127.0.0.1:55434:5432 postgres:16-alpine
docker exec webhook-inspector-postgres createdb -U postgres webhook_inspector_test
```

Create a local `.env.local` (never commit it) with at least:

```dotenv
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55434/webhook_inspector
TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55434/webhook_inspector_test
BETTER_AUTH_URL=http://localhost:3000
BETTER_AUTH_SECRET=local-dev-secret-at-least-thirty-two-characters
APP_URL=http://localhost:3000
ALLOW_PRIVATE_FORWARD=true
```

`ALLOW_PRIVATE_FORWARD=true` is for local development only so the worker can
forward to the built-in `/demo/receiver` on localhost. Keep it `false` in public
deployments. All environment variables and defaults are listed below.

```bash
bun run db:migrate
bun run db:seed          # idempotent demo user, 2 endpoints, 12 deliveries
bun dev                  # http://localhost:3000
```

For a production-mode local run:

```bash
bun run build
bun run start
```

`bun run start` runs Node with the 64 KB transport header limit described above.

### Send a signed webhook

Open an endpoint in the UI, copy its ingest path and signing secret, then:

```bash
export APP_URL=http://localhost:3000     # or https://webhook-inspector.filixer.uk
export INGEST_PATH=/hooks/<slug>
export WEBHOOK_SECRET='whsec_...'
export BODY='{"hello":"world"}'

export SIGNATURE="sha256=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" -binary | xxd -p -c 256)"
curl -i -X POST "$APP_URL$INGEST_PATH" \
  -H 'Content-Type: application/json' \
  -H "X-Webhook-Signature: $SIGNATURE" \
  --data-raw "$BODY"
```

No `xxd`? Compute the same signature with Node:

```bash
export SIGNATURE="sha256=$(node -e 'const c=require("node:crypto"); console.log(c.createHmac("sha256", process.argv[1]).update(process.argv[2]).digest("hex"))' "$WEBHOOK_SECRET" "$BODY")"
```

The HMAC must be computed over the exact bytes sent as the body. A missing
signature still accepts the delivery with verdict `missing`; a wrong or malformed
signature stores `invalid`. The example above was verified against the live demo
on 2026-12-25: the endpoint returned `202 Accepted` with a delivery ID, and the
delivery appeared in the UI with a `Valid` signature badge.

## Environment variables

| Variable                | Required | Default                                 | Notes                                                      |
| ----------------------- | -------- | --------------------------------------- | ---------------------------------------------------------- |
| `DATABASE_URL`          | yes      | —                                       | PostgreSQL 16 connection URL                               |
| `BETTER_AUTH_SECRET`    | yes      | —                                       | Better Auth signing secret (32+ chars)                     |
| `BETTER_AUTH_URL`       | yes      | `http://localhost:3000`                 | Public origin used by auth                                 |
| `APP_URL`               | no       | `BETTER_AUTH_URL`                       | Public origin used by the seed for `/demo/receiver`        |
| `PORT`                  | no       | `3000`                                  | Node server port                                           |
| `WORKER_POLL_MS`        | no       | `1000`                                  | Worker poll interval                                       |
| `FORWARD_TIMEOUT_MS`    | no       | `5000`                                  | Per-attempt outbound timeout                               |
| `RETRY_BASE_DELAY_MS`   | no       | `5000`                                  | Backoff base                                               |
| `RETRY_MULTIPLIER`      | no       | `4`                                     | `delay = base × multiplier^retryCount`                     |
| `RETRY_MAX_ATTEMPTS`    | no       | `5`                                     | Attempts in a chain (initial/replay is #1)                 |
| `ALLOW_PRIVATE_FORWARD` | no       | `false`                                 | Local dev/tests only; bypasses SSRF IP checks when `true`  |
| `MAX_BODY_BYTES`        | no       | `1048576`                               | 1 MB ingest body cap                                       |
| `STALE_JOB_MS`          | no       | `60000`                                 | Reclaim running jobs locked longer than this               |
| `SEED_DEMO_EMAIL`       | no       | `demo@webhook-inspector.local`          | Seed demo login email                                      |
| `SEED_DEMO_PASSWORD`    | no       | `demo-password-2027`                    | Seed demo login password                                   |
| `TEST_DATABASE_URL`     | tests    | `postgresql://…/webhook_inspector_test` | Separate DB used by Vitest/Playwright; must end in `_test` |

Limits enforced by the app: endpoint name ≤ 120 characters; `forwardUrl` ≤ 2048
characters and must be `http:`/`https:`; body ≤ 1 MB; total request headers ≤
32 KB; page size default 20, max 100; slug 24 base62 chars; secret 49 chars.

## Testing and verification

```bash
bun run lint                    # ESLint
bun run typecheck               # tsc --noEmit
bun run test                    # Vitest: pure units, real-Postgres integration, context-mocked UI
bun run build                   # Vite production build + Nitro server bundle
bun run test:e2e                # Playwright against production build + test database
bun run test src/lib/forward    # focused suite
bun run check                   # Prettier check (see note below)
```

Vitest integration tests run against real PostgreSQL using `TEST_DATABASE_URL`
and truncate between tests; they refuse a database URL not ending in `_test`.
Playwright's global setup runs migrations, truncates the test database, seeds
demo data, and starts the production server with `ALLOW_PRIVATE_FORWARD=true` so
the replay flow can reach the built-in `/demo/receiver`. E2E tests use Chromium.

`bun run check` currently reports formatting differences only in the pre-existing
`opencode.jsonc` configuration file; application code passes lint/typecheck/tests.

### Measured results

Measured on 2026-12-25 on local Linux with Bun 1.4.5, Node 26.13.1, and PostgreSQL
16 (`postgres:16-alpine`):

- `bun run test`: **45 test files, 323 tests passed**.
- `bun run test:e2e`: **3 Playwright tests passed** against the production build
  (create endpoint/ingest, inspect 404, replay success) in 19.4 seconds.
- `bun run lint`, `bun run typecheck`, and `bun run build`: exit 0.
- Docker image `webhook-inspector:verify`: built successfully (1.08 GB after
  adding `curl`), migrations ran, container `/healthz` returned `{"ok":true}`
  and `/` returned HTTP 200.
- Live verification: `GET https://webhook-inspector.filixer.uk/healthz` returned
  HTTP 200 `{"ok":true}`. The signed curl example (both the OpenSSL/xxd form and
  the Node HMAC form) returned `202` and stored `valid` deliveries. The demo
  login opened the seeded `502 → 200` retry chain, and clicking Replay produced a
  new `Replay` attempt that succeeded with HTTP 200 against
  `https://webhook-inspector.filixer.uk/demo/receiver` while
  `ALLOW_PRIVATE_FORWARD=false`.

## Deployment

### Docker

The multi-stage `Dockerfile` builds the TanStack Start app with Bun 1.4.5 and
runs the Node 26 production server. The runtime image keeps Bun for migrations
and seeding, installs `curl` for Coolify's healthcheck, and runs
`bun run db:migrate` before starting in the documented Coolify flow. `.env*`
files are excluded from the Docker build context.

```bash
docker build -t webhook-inspector .
docker run --rm -p 3000:3000 \
  -e DATABASE_URL=postgresql://… \
  -e BETTER_AUTH_SECRET=… \
  -e BETTER_AUTH_URL=https://your.domain \
  -e APP_URL=https://your.domain \
  webhook-inspector
```

Run `bun run db:migrate` before the first start (or configure it as the release
command) and optionally `bun run db:seed` once for the demo data.

### Coolify

Live instance details:

- Project: **Webhook Inspector**, environment `production`, server `localhost`.
- Application: Git repository `thanhhuy44/webhook-inspector`, branch `main`,
  build pack **Dockerfile**, exposed port `3000`, health check path `/healthz`,
  pre-deployment command `bun run db:migrate`.
- Domain: `http://webhook-inspector.filixer.uk` registered in Coolify behind
  Cloudflare HTTPS (`https://webhook-inspector.filixer.uk` is the public URL).
- Database: PostgreSQL 16 standalone resource in the same project/environment.
- Environment: `DATABASE_URL` (internal Coolify Postgres URL), random
  `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL=https://webhook-inspector.filixer.uk`,
  `APP_URL=https://webhook-inspector.filixer.uk`, `PORT=3000`,
  `ALLOW_PRIVATE_FORWARD=false`, and demo seed credentials. Keep **one replica**:
  the worker is in-process and not horizontally scaled in this MVP.
- Seed once after the first successful deployment by running `bun run db:seed`
  in the application container (Coolify terminal/exec). The seed is idempotent
  and skips if the demo workspace already exists. On a brand-new database,
  Coolify skips the pre-deployment command during the first deployment when no
  old container exists, so run `bun run db:migrate` once in the new container
  before seeding as well; later deployments run migrations automatically.

No automatic delivery retention/cleanup is implemented; deliveries stay until
their endpoint is deleted.

## Project structure

```text
src/
  routes/                 thin TanStack Router routes, loaders, server routes
    hooks/$slug.ts        public POST /hooks/{slug}
    demo/receiver.ts      public demo receiver
    healthz.ts            database-backed health check
    _authenicated/        endpoints and delivery pages
  features/               endpoint, delivery, auth, home, shell UI modules
  orpc/router/            endpoint and delivery procedures
  db/schema/              Drizzle tables (workspaces, endpoints, deliveries,
                          forward_attempts, jobs, auth tables)
  db/seed.ts              idempotent demo seed
  lib/ingest/             bounded raw-body ingest handler
  lib/webhooks/           HMAC-SHA256 sign/verify helpers
  lib/forward/            headers, retry policy, send execution, worker
  lib/http/               SSRF guard, bounded body reader
  lib/worker/             Nitro startup plugin for the worker
e2e/                      Playwright critical flows + DB setup
drizzle/                  SQL migrations and snapshots
docs/screenshots/         README screenshots
Dockerfile                production image
```

## Non-goals

This MVP intentionally does not include event routing/transform rules, custom
forward header configuration, multiple forward targets/fan-out, scheduled
webhooks, WebSocket/SSE live tail, teams/multiple workspaces/billing, automatic
retention, email/Slack notifications, SDK/CLI, GraphQL, redirect following,
signature schemes beyond `sha256=<hex>`, timestamp tolerance, OAuth/social login,
binary file download, endpoint import/export, or horizontal worker scaling.

## License

[MIT](LICENSE) © 2026 Thanh Huy
