# Project Rules

This file provides guidance to the OpenCode agent when working with code in this repository.

## 🚨 Highest Priority Rule / Core Directive (Non-Negotiable)

- **Absolute Truthfulness & Anti-Hallucination**: Do not fabricate, do not lie, and do not embellish or invent information. Never guess, assume, or speculate on APIs, libraries, functions, or system behaviors without concrete grounding in the codebase or official documentation.
- **Default Assumption: Internal Knowledge is Outdated**: Always assume that pre-trained internal knowledge is outdated. Never rely on static memory to guess APIs, syntax, or architectural patterns for rapidly evolving modern technologies (React 19, TanStack Start/Router, Tailwind CSS v4, oRPC, better-auth, Drizzle ORM, Vitest, etc.).
- **Mandatory Live Research & Tool Usage**:
  - **Strictly adhere to Code Rules**: Always follow the architectural and coding standards specified in `AGENTS.md` and `.opencode/rules/*`.
  - **Proactively use all available tools**: Actively leverage Web Search, Web Fetch, available MCP servers (Context7 for official documentation, shadcn MCP, Chrome DevTools, DB/oRPC tools), as well as project Skills and Sub-Agents.
  - **Inspect current documentation and code examples** before designing or writing code to ensure 100% accuracy and prevent applying deprecated or obsolete patterns.

## Project Overview

TanStack Start fullstack template with React 19, oRPC type-safe API, Drizzle ORM (PostgreSQL), better-auth authentication, Shadcn UI, and Tailwind CSS v4.

## Commands

```bash
# Dev server on port 3000
bun dev

# Lint & format
bun run lint                   # ESLint
bun run format                 # Prettier write + ESLint fix
bun run check                  # Prettier check only

# Testing (Vitest)
bun run test                   # Run all unit tests
bun run test:watch             # Run tests in watch mode
bun run test:coverage          # Run tests with coverage

# Database (Drizzle Kit, reads .env.local then .env)
bun run db:generate            # Generate migrations from schema changes
bun run db:migrate             # Apply pending migrations
bun run db:push                # Push schema directly to DB (dev only)
bun run db:studio              # Interactive DB GUI

# Auth schema generation
bunx @better-auth/cli generate --config src/lib/auth/index.ts

# Add Shadcn UI components (base-nova preset, Base UI, lucide icons)
bunx shadcn@latest add <component>

# Build
bun run build
```

## Architecture

### Path Aliases

Two aliases resolve to `src/`: `@/` (Node subpath imports in package.json) and `@/` (tsconfig paths). Shadcn components use `@/` convention. Both work interchangeably.

### Routing (TanStack Router - file-based)

- `src/routes/` - File-system routes. `routeTree.gen.ts` is auto-generated (DO NOT EDIT).
- `src/routes/__root.tsx` - Root document shell, global providers, devtools.
- Route files should be **thin**: routing, loaders, search params validation, page assembly only. Domain logic goes in `src/features/<name>/`.
- Protected routes: use `_authenicated/route.tsx` layout guard pattern (prefix `_` = pathless layout).

### API Layer (oRPC)

- `src/orpc/router/` - Server-side procedure definitions (Zod input validation).
- `src/orpc/procedure.ts` - Procedure middleware builders (`publicProcedure`, `protectedProcedure`).
- `src/orpc/client.ts` - Isomorphic client: direct router call on server, RPCLink fetch on client. Exports `client` (raw) and `orpc` (TanStack Query utils).
- `src/routes/api.rpc.$.ts` - RPC catch-all handler at `/api/rpc`.
- `src/routes/api.$.ts` - OpenAPI handler at `/api` with auto-generated docs.

### Database (Drizzle ORM + PostgreSQL)

- `src/db/schema/` - One file per table/module (e.g. `user.ts`, `session.ts`), barrel-exported via `src/db/schema/index.ts`. Config reads `DATABASE_URL` from `.env.local`.
- `src/db/index.ts` - Drizzle client instance with schema.
- `drizzle/` - Generated migration files.
- `drizzle.config.ts` - Drizzle Kit config (loads dotenv from `.env.local`, `.env`).

### Authentication (better-auth)

- `src/lib/auth/index.ts` - Server-side auth config with Drizzle adapter and `tanstackStartCookies()` plugin.
- `src/lib/auth/client.ts` - Client-side auth instance (`authClient.useSession()`).
- `src/lib/auth/functions.ts` - Server functions for session retrieval (`getSession`, `ensureSession`).
- `src/routes/api/auth/$.ts` - Auth catch-all route handler.

### Environment Variables

- `src/env.ts` - Type-safe env via `@t3-oss/env-core`. Server vars use `process.env`, client vars require `VITE_` prefix and use `import.meta.env`.
- `.env.local` - Local secrets (DATABASE_URL, BETTER_AUTH_SECRET). Gitignored (`*.local`).

### UI & Styling

- `components.json` - Shadcn CLI config (style `base-nova`, Base UI primitives, neutral base color, `@/components` aliases).
- `src/components/ui/` - Shadcn UI primitives (Base UI + Nova preset, CSS variables).
- `src/lib/utils.ts` - `cn()` re-exported from the `cn` package (shadcn v4 compiled class merging).
- `src/styles.css` - Tailwind v4 (`@import 'tailwindcss'`), shadcn v4 theme (`@import 'shadcn/tailwind.css'`), theme tokens (light/dark).
- Fonts: Geist Variable (sans) via `@fontsource-variable/geist`.

### TanStack Query Integration

- `src/components/root-provider.tsx` - QueryClient factory, wired into router context.
- `src/components/devtools.tsx` - TanStack Query devtools panel plugin, registered in `src/routes/__root.tsx`.
- SSR query integration via `@tanstack/react-router-ssr-query` in `src/router.tsx`.

## Code Rules

### Mandatory

- **Outdated Training Data Awareness** - Always assume internal pre-trained memory is outdated, frozen, and incomplete. Never rely on static recall for modern frameworks and libraries.
- **Mandatory Live Retrieval & Honesty** - Proactively search and fetch the latest documentation from the internet using configured MCPs (Context7, TanStack CLI, domain MCPs) or web search before answering or implementing. Be strictly honest: zero tolerance for hallucinations, guessing, or fabricating non-existent APIs, options, or behavior.
- **ES6 arrow functions only** - No `function` declarations for components, handlers, helpers.
- **Explicit type annotations** - Annotate params, return types, props. Never use `any`.
- **Infer from schemas** - Use `z.infer<typeof schema>`, `typeof table.$inferSelect` / `$inferInsert`. Don't duplicate types.
- **No premature memoization** - React 19 compiler handles it. Only add `useMemo`/`useCallback`/`React.memo` after profiling confirms a bottleneck, with a comment explaining why.
- **Mandatory Feature Unit Tests** - Whenever creating or updating any UI component in `src/features/<name>/`, corresponding unit tests MUST be created or updated in `src/features/<name>/__test__/`.
- **Zero Hallucination & Live Verification First** - Never fabricate, lie, or embellish. Always assume internal knowledge is outdated; proactively use Web Search, Web Fetch, MCPs (Context7, shadcn, etc.), Skills, and Sub-Agents to consult the latest official documentation and patterns before writing code.

## MCP & CLI Usage Guidelines

- **Knowledge Freshness & Mandatory Live Retrieval**: Pre-trained model knowledge is frozen and outdated for modern web stacks (React 19, Tailwind v4, TanStack Start/Router, oRPC, better-auth, Drizzle). The agent MUST proactively fetch live, up-to-date documentation via configured MCP tools or internet search BEFORE writing code or answering technical questions. See `.opencode/rules/knowledge-retrieval-and-honesty.md`.
- **Strict Honesty & Anti-Hallucination**: Absolute honesty is mandatory. NEVER fabricate, assume, or hallucinate non-existent functions, arguments, CSS classes, configuration options, or CLI commands. If documentation is missing or a tool fails (e.g. MCP connection error), report it truthfully and explicitly state what is verified vs. unknown.
- **Proactive by Default**: Inspect and use relevant MCP tools (e.g. Context7 for docs, browser DevTools for UI verification, DB/API tools) automatically without waiting for explicit user prompts.
- **shadcn/ui MCP — Mandatory for UI Development**: When implementing, modifying, or refactoring UI components, the agent MUST proactively use the available shadcn/ui MCP whenever applicable.
- **TanStack CLI over TanStack MCP**: For all tasks related to the TanStack ecosystem (searching docs, querying documentation, discovering libraries, add-ons, or templates), use direct `tanstack` CLI commands instead of TanStack MCP (`tanstack mcp` is deprecated/removed).
  - **Prerequisite / Installation**: If `tanstack` command is not available in the environment, suggest the user install it globally (`bun add -g @tanstack/cli` / `npm i -g @tanstack/cli`) or run via `bunx @tanstack/cli`.
  - **Deterministic JSON Output**: Always append `--json` to `tanstack` commands for reliable parsing.
  - **Key Commands**:
    - Search Docs: `tanstack search-docs "<query>" [--library <lib>] --json`
    - Read Specific Doc: `tanstack doc query <doc-path> --json`
    - List Libraries: `tanstack libraries --json`
    - Query Ecosystem: `tanstack ecosystem [--category <category>] --json`
    - List Add-ons: `tanstack create --list-add-ons --framework React --json`
    - Add-on Details: `tanstack create --addon-details <addon> --framework React --json`
- **Verification & Accuracy**: Prefer MCP/CLI over guessing or static knowledge. Before declaring a task complete, verify results using available tools.

## Anti-useState / Anti-useEffect Pattern

Avoid `useState` and `useEffect` by default in React code. Prefer simpler, declarative patterns:

### Preferred Alternatives

- **Derived / Computed Values**: Calculate directly during render; derive from existing props/state/context/constants.
- **Server / Query Data**: Use project query layer (`oRPC` / TanStack Query) instead of manual `useEffect` fetching.
- **URL / Search State**: Store filter and search parameters in URL search params.
- **Event-driven Logic**: Perform state transitions directly inside event handlers.
- **Form State**: Use project form primitives/resolvers (`react-hook-form` + `zod`).

### `useEffect` Rules

- **Do NOT use for**: Derived state, data transformations, synchronizing state, data fetching (when queries exist), handling user events, or work that belongs on the server.
- **Key Question**: _"Is this an external side effect, or state synchronization?"_ Do not use effects for state sync.

### `useState` Rules

- **Do NOT use for**: Storing values that can be derived from props, state, URL params, server data, form state, or constants. Avoid duplicated state and maintain a single source of truth.

### Exceptions

- Legitimate use cases: Local interactive UI state (non-derivable), external subscriptions, browser API lifecycle sync, timers, imperative 3rd-party libs, WebSockets. Require clear code justification.

## Component Internal Structure & Declaration Order

When authoring or refactoring any React component file, strictly maintain the following top-to-bottom layout order:

1. **Imports**: External libraries first, followed by internal aliases (`@/...`), styles/constants, and types.
2. **Constants Outside Component**: Static configurations, pure helper functions, or stable constants declared outside the component function.
3. **Component Name & Signature**: Named ES6 arrow function (`export const MyComponent = (props: Props): ReactNode => {`).
4. **`useState`**: Local interactive UI states.
5. **Custom Hooks**: Standard hooks (`useTranslation`, router hooks `useParams`/`useSearch`, `usehooks-ts`, context hooks `useXContext`, store selectors).
6. **Other `const` & `useMemo`**: Derived calculations, computed values, and memoized variables.
7. **`useQuery` & `useMutation`**: TanStack Query server data fetching and mutations.
8. **Functions & Handlers**: Event callbacks, form submit handlers, and helper methods.
9. **`useEffect`**: Imperative lifecycle side effects (strictly follow the Anti-useEffect rule; use only when non-derivable).
10. **DOM / JSX Return**: Return statement rendering Ant Design components (`return (<div>...</div>);`).

## Code Review & Verification

Before completing any task:

1. Inspect code for unnecessary `useState` / `useEffect` and refactor to derived/event-driven patterns.
2. Avoid introducing non-essential synchronization state.
3. Verify changes using relevant MCP tools whenever available.

### Structural

- **Thin route files** - Routes handle routing, loaders, search params only. Domain logic lives in `src/features/<name>/`.
- **Feature modules** in `src/features/<name>/` - Feature-specific UI, forms, hooks, helpers. Follow src/features/todo/ as the canonical reference pattern (components/, modals/, context/, **test**/):
- **Reusable primitives** in `src/components/ui/` - Generic components (Button, Input, Card).
- **Don't run typecheck/build after small changes** - Focus on clean code first. Run only at milestones or when requested.

### Feature Development Lifecycle

When building end-to-end features, follow this order:

1. **Schema** - Define the Drizzle table in `src/db/schema/<table>.ts`, export it from `src/db/schema/index.ts`, generate migration.
2. **Procedure** - Create oRPC procedure in `src/orpc/router/` with Zod validation.
3. **Route & Loader** - Prefetch in route loader via `queryClient.ensureQueryData(orpc.<name>.queryOptions(...))`.
4. **Feature UI** - Build components in `src/features/<name>/`, consume data via `useQuery(orpc.<name>.queryOptions(...))`.

## Config Details

- **TypeScript**: strict mode, `ES2022` target, bundler module resolution, `verbatimModuleSyntax`.
- **Prettier**: semicolons enabled, double quotes, 2-space indentation, 80-character print width, `trailingComma: 'all'`, `arrowParens: 'always'`, `endOfLine: 'auto'`; imports sorted by `@trivago/prettier-plugin-sort-imports` (react → packages → `@/` aliases → relative imports, blank-line separated).
- **ESLint**: TanStack config base with relaxed cycle/import-order/require-await rules.
- **Vite plugins order**: devtools, tailwindcss, tanstackStart, viteReact (react must come AFTER tanstackStart).
- **Package manager**: bun (uses `bun.lock` for deterministic dependency resolution).
