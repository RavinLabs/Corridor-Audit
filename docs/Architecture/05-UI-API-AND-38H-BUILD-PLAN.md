# 05 — UI, API & Delivery (Implemented)

> **Source:** [`src/app/`](../../src/app/) · [`scripts/start.mjs`](../../scripts/start.mjs) · [`next.config.mjs`](../../next.config.mjs) · [`package.json`](../../package.json)
> **Also:** [`../ARCHITECTURE.md`](../ARCHITECTURE.md) · [`../developer/api-reference.md`](../developer/api-reference.md) · [`../openui/README.md`](../openui/README.md)

---

## 1. Web UI (Next.js 15 App Router)

The web layer is a **Next.js 15 App Router** application (`next dev -H 127.0.0.1 -p 1254` via `npm run dev`). Key surfaces:

| Route | Purpose |
|---|---|
| `/` (`src/app/page.tsx`) | Workbench landing (case list, run controls, trajectory console) |
| `/login` | Auth entry (local / Cognito modes) |
| `/workspace/[[...segments]]` | Main workspace: case inspector, raw data vault, terminal, OpenUI Live view (`/workspace/openui-live`) |
| `/design/live-run` | Live-run design playground |
| `src/web` | Standalone landing page (`npm run dev:web`, port 3001) |

Styling: Tailwind CSS (`tailwind.config.ts`) with design tokens in `src/app/globals.css` (shadcn-style HSL semantic tokens, console palette, lp* OpenUI surface tokens; theme switching by `class` strategy plus `html[data-theme]` overrides in `globals.css`).

## 2. Start / Build Model

`npm start` → `scripts/start.mjs`:

1. Loads `.env` (`dotenv/config`).
2. Defaults: `HOST=127.0.0.1`, `PORT=1254`; `CORRIDOR_AUTH_MODE` auto-set to `local` on loopback hosts (generates a local vault key at `data/.vault-key` if missing).
3. If the Next.js bundle is stale (any source input newer than `.next/BUILD_ID`), runs `next build`.
4. Starts `next start -H <host> -p <port>` and opens the browser after 1.8 s unless `--no-open` / `NO_OPEN=1`.

`npm run dev` starts `next dev -H 127.0.0.1 -p 1254`; `npm run dev:web` starts the standalone landing on port 3001.

## 3. API Surface (38 route files)

Grouped by domain under `src/app/api/**`:

| Group | Route files (count) |
|---|---|
| `auth` | `auth/login`, `auth/logout`, `auth/callback`, `auth/local` (4) |
| `cases` | `cases/[caseId]/run` (1) |
| `ingestions` | `ingestions`, `ingestions/[id]`, `ingestions/[id]/reprocess` (3) |
| `integrations` | `integrations`, `integrations/[provider]/connect`, `.../disconnect`, `.../sync`, `.../callback` (5) |
| `openui` | `openui/stream`, `openui/conversations`, `openui/conversations/[id]`, `openui/conversations/[id]/checkpoint`, `openui/fee-flags` (5) |
| `webhooks` | `webhooks/inbound`, `webhooks/email` (2) |
| `audit` | `audit/upload`, `audit-log` (2) |
| `breakpoints` | `breakpoints/[caseId]/resolve` (1) |
| `queue` | `queue/dead-letters`, `queue/dead-letters/[caseId]/replay` (2) |
| `report` | `report`, `report/[caseId]` (2) |
| `settings` | `settings/provider`, `settings/models`, `settings/test`, `settings/workspace`, `settings/data` (5) |
| Core | `events`, `health`, `history`, `profile`, `runtime/status`, `terminal` (6) |

Total: **38 route files**. Full method/RBAC contract: [`../developer/api-reference.md`](../developer/api-reference.md) and [`../openui/05-developer-api-reference.md`](../openui/05-developer-api-reference.md).

## 4. OpenUI Live Integration

**OpenUI Live** (`/workspace/openui-live`, component: [`src/components/openui-live-view.tsx`](../../src/components/openui-live-view.tsx)) adds the live LLM OpenUI Lang streaming surface:

- `POST /api/openui/stream` — NDJSON frames (`meta`, `thinking`, `replace`, `error`, `done`) for OpenUI Lang output.
- Conversations, messages, and stop/continue checkpoints (3 SQLite tables: `openui_conversations`, `openui_messages`, `openui_checkpoints`).
- Fee-flag audit events, History panel (Today / Previous 7 days / Older / Archived), rename/archive/delete.
- Generated OpenUI Lang library: 106 spec components in 12 groups (86 unique upstream general/chat components + 20 app-specific settlement and visual components) via `npm run openui:spec` / `npm run openui:smoke`.

Full docs: [`../openui/README.md`](../openui/README.md).

## 5. Delivery History

Releases follow [`docs/VERSIONING.md`](../VERSIONING.md):

| Version | Date | Scope |
|---|---|---|
| 0.1.0 | 2026-11-26 | Core: ingestion, parsers, agents, deterministic tools, SQLite, auth, CLI |
| 0.1.1 | 2026-11-26 | Fixes |
| 0.2.0 | 2026-11-27 | Integrations (Stripe/Wise/QuickBooks/Xero polling), vault encryption, audit log |
| 0.3.0 | 2026-11-28 | Checkpoints, rate-limit pause, dead-letter replay, trajectory persistence |
| 0.4.0 | 2026-11-29 | DataTrustReport, tolerant JSON, targeted re-runs, analytics |
| 0.5.0 | 2026-11-30 | Evidence-aware verdicts, provider reliability, reconciled demo data |
| Unreleased | 2026-12-21 – 23 | OpenUI Live integration and component-library expansion: 61-commit baseline chronology (`b4ba903` → `18edc04`), conversations/checkpoints/History, fee flags, 106-component library, and 10-document engineering suite |

See [`CHANGELOG.md`](../../CHANGELOG.md) and [`../openui/08-change-log.md`](../openui/08-change-log.md) for the full chronology.

## 6. Common Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Next.js dev server (port 1254) |
| `npm run dev:web` | Standalone landing (port 3001) |
| `npm start` | Production start via `scripts/start.mjs` (rebuild if stale) |
| `npm run build` | `next build` + CLI esbuild bundle |
| `npm test` | 21 test files (`node --import tsx --test tests/*.test.ts`) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run openui:spec` | Regenerate the 106-component OpenUI spec |
| `npm run openui:smoke` | Offline spec-drift + parser fixture gates |
| `npm run db:backup` | SQLite backup (`VACUUM INTO`) |
| `npm run cli` | CLI audit runner (`node dist/cli.js`) |
