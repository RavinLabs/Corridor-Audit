# 06 · Operations, Build & Verification Guide

**Source:** [`scripts/start.mjs`](../../scripts/start.mjs) · [`scripts/generate-openui-spec.mjs`](../../scripts/generate-openui-spec.mjs) · [`scripts/openui-smoke.mjs`](../../scripts/openui-smoke.mjs) · [`next.config.mjs`](../../next.config.mjs) · [`package.json`](../../package.json)
**Default endpoint:** `http://127.0.0.1:1254`

---

## 1. Build & Start Model

CorridorAudit is started through `scripts/start.mjs`, which **builds a production bundle** (`next build`) rather than running `next dev`:

```mermaid
flowchart TD
    Start["npm run start<br/>node scripts/start.mjs --no-open"] --> Env["Resolve HOST/PORT<br/>default 127.0.0.1:1254<br/>CORRIDOR_AUTH_MODE=local on loopback<br/>generate data/.vault-key if absent"]
    Env --> Stale{"bundleIsStale()?<br/>any mtime in src, public,<br/>configs, package.json,<br/>start.mjs > .next/BUILD_ID"}
    Stale -->|Yes| Build["next build<br/>~45s - 4min"]
    Stale -->|No| Serve
    Build --> Serve["next start -H 127.0.0.1 -p 1254"]
    Serve --> Verify["GET /workspace/openui-live<br/>inspect served HTML + CSS"]
```

| Script | Command | Purpose |
| :--- | :--- | :--- |
| `npm run start` | `node scripts/start.mjs` | Rebuild if stale, then `next start` on `127.0.0.1:1254` and open browser |
| `npm run dev` | `next dev -H 127.0.0.1 -p 1254` | Development server with hot reload |
| `npm run build` | `next build && npm run build:cli` | Full production build + CLI bundle |
| `npm run openui:spec` | `tsx scripts/generate-openui-spec.mjs` | Regenerate `src/lib/openui-library-spec.json` |
| `npm run openui:smoke` | `tsx scripts/openui-smoke.mjs` | Offline spec-drift + 4 parser fixtures |
| `npm run openui:smoke -- --live` | `tsx scripts/openui-smoke.mjs --live` | Offline checks + 3 live generation checks |
| `npm run typecheck` | `tsc --noEmit` | TypeScript validation |
| `npm test` | `node --import tsx --test tests/*.test.ts` | 21 test files |

### Critical Operator Rule: Stale Production Bundle

Because `scripts/start.mjs` runs `next start` (not `next dev`), editing `src/**` does **not** hot-reload in the browser. Always restart the launcher so `bundleIsStale()` triggers a rebuild, then hard-refresh (`Ctrl+Shift+R`).

```powershell
# Stop the launcher and its next start child, then relaunch
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
  Where-Object { $_.CommandLine -match 'scripts/start.mjs|next.*start -H 127\.0\.0\.1 -p 1254' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Start-Process -FilePath "node" -ArgumentList "scripts/start.mjs --no-open" -WindowStyle Hidden
```

Verification that the new build is live:

```powershell
$html = (Invoke-WebRequest "http://127.0.0.1:1254/workspace/openui-live").Content
$html.Contains('has-[aside]:pl-[7px]')   # True for 16px left gap
$html.Contains('sticky top-0')           # True for aligned composer
$html.Contains('pt-2 pb-4')              # True for 8px top / 16px bottom
Get-Item .next\BUILD_ID, src\components\corridor-workspace.tsx | Select-Object Name, LastWriteTime
```

`BUILD_ID` mtime must be **newer** than every edited source file. Documented in `docs/developer/bug-fixes/04-stale-production-bundle.md`.

---

## 2. Environment Variables

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `HOST`, `PORT` | `127.0.0.1`, `1254` | Bind address for `scripts/start.mjs` |
| `NO_OPEN` / `--no-open` | off | Suppress automatic browser launch |
| `CORRIDOR_AUTH_MODE` | `local` on loopback, `cognito` in production | Auth mode; local loopback permits sign-in-free mode |
| `CORRIDOR_DB_PATH` | `data/corridoraudit.db` | SQLite database path (`:memory:` supported) |
| `CORRIDOR_VAULT_KEY` / `CORRIDOR_VAULT_KEY_FILE` | `data/.vault-key` | 64-char hex AES-256-GCM vault key, auto-generated on loopback |
| `CORRIDOR_ALLOW_UNSCANNED_LOCAL` | `1` on loopback | Allow local unscanned ingestion |
| `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL` | auto-detected | Active LLM provider resolution (`ACTIVE_MODEL_SLOT = "corridor-active-model"`) |
| `<PROVIDER>_API_KEY`, `<PROVIDER>_MODEL` | see below | Per-provider credentials/models |
| `OLLAMA_BASE_URL`, `OLLAMA_MODEL` | `http://localhost:11434/v1`, `llama4:scout` | Local Ollama endpoint (no key required) |
| `OPENUI_BASE_URL` | `http://127.0.0.1:1254` | Base URL for `openui:smoke -- --live` |
| `NEXT_PUBLIC_BUILD_COMMIT`, `NEXT_PUBLIC_BUILD_TREE_STATE`, `NEXT_PUBLIC_APP_VERSION` | injected by `next.config.mjs` | Build provenance (`git rev-parse --short=12 HEAD`, `git status --porcelain`) |
| `HOT_FOLDER`, `MAX_CONCURRENT_LLM_CALLS`, `CORRIDOR_PUBLIC_BASE_URL` | see `.env.example` | Hot-folder ingestion, concurrency, public URL |

### Provider Defaults (`src/core/llm/providers.ts:85-119`)

| Provider | Base URL | Default Model | Env Key | Auto-Detect Rank |
| :--- | :--- | :--- | :--- | ---: |
| `nvidia` | `https://integrate.api.nvidia.com/v1` | `nvidia/nemotron-3.5-super-vl-120b-a12b` | `NVIDIA_API_KEY` | 1 |
| `openai` | `https://api.openai.com/v1` | `gpt-6.2-sol` | `OPENAI_API_KEY` | 2 |
| `gemini` | `https://generativelanguage.googleapis.com/v1beta` | `gemini-2.5-flash` | `GEMINI_API_KEY` | 3 |
| `anthropic` | `https://api.anthropic.com/v1` | `claude-sonnet-5-5` | `ANTHROPIC_API_KEY` | 4 |
| `groq` | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` | `GROQ_API_KEY` | 5 |
| `openrouter` | `https://openrouter.ai/api/v1` | `meta-llama/llama-3.3-70b-instruct:free` | `OPENROUTER_API_KEY` | 6 |
| `ollama` | `http://localhost:11434/v1` | `llama4:scout` | none | manual |

---

## 3. Verification Gates

### 3.1 Offline Smoke (`npm run openui:smoke`)

1. **Spec drift check:** canonical sorted JSON of committed `src/lib/openui-library-spec.json` vs `corridorOpenUILibrary.toSpec()`.
2. **4 valid fixtures** parsed via `createStreamingParser(committedSpec.schema, committedSpec.root).set(program, true)` checking `result.meta?.errors`:
   - Generic dashboard (`Stack`, `Card`, `TextContent`, `AreaChart`, `Series`)
   - Corridor case (`VerdictBanner`, `CalloutNote`)
   - New components (`Sparkline`, `ProgressBar`, `Heatmap`, `Gauge`, `VisualPlaceholder`)
   - Banner, image thumbnail, connected flow, infographic, controlled theme, and conversation blocks
3. **1 invalid fixture** (`NoSuchComponent`) asserted to produce errors.
4. Exit `0` on `SMOKE PASS`, `1` on `SMOKE FAIL (<failures>)`.

### 3.2 Live Smoke (`npm run openui:smoke -- --live`)

Posts three fixed prompts to `${OPENUI_BASE_URL}/api/openui/stream` with `{ prompt }`, parses NDJSON lines for `replace` (`final`) and `error`:

| Prompt | Assertions |
| :--- | :--- |
| `"Create a Q4 budget dashboard: KPI cards for revenue, operating spend, gross margin and runway, a monthly cash flow chart, budget vs actual horizontal bars by department, and a recent invoices table. Use clearly labelled sample data."` | `/^\s*root\s*=/m`, clean validation, no `error` frame |
| `"Audit the selected case: explain the verdict, fee findings, evidence and recommended next step."` | `VerdictBanner` present, clean validation, no `error` frame |
| `"Create a polished welcome panel for this app with a prominent feature banner and a compact logo thumbnail. Use the supplied local assets /banner.svg and /logo.svg with clear alt text. Add a consistent palette and three short feature cards. Do not invent image URLs or real business facts."` | `Banner` and `Thumbnail` present, clean validation, no `error` frame |

---

## 4. Troubleshooting Matrix

| Symptom | Cause | Resolution |
| :--- | :--- | :--- |
| CSS/layout edits not visible after browser refresh | Running `next start` with stale `.next` bundle | Restart `scripts/start.mjs`, wait for rebuild, `Ctrl+Shift+R` |
| `403 Cross-origin request rejected` on local HTTP | Loopback origin mismatch between `localhost` and `127.0.0.1` | Use the same host/port in the address bar; fixed in `public-origin.ts` / `authorization.ts` |
| `503` on `/api/openui/stream` under Cognito | Route not `workspaceScoped`; non-default workspace calling shared orchestrator | Use default workspace or run in `local` auth mode |
| `Stream error` banner with no UI | No LLM API key configured or provider error | Configure under **Settings → Providers**; zero fallback templates by design |
| `[Model stopped early: finish_reason=...]` | Provider terminated before natural stop | Visible in Reasoning trace; increase provider budget or shorten prompt |
| `404` on `/api/breakpoints/[caseId]/resolve` | No pending durable breakpoint | Guarded by `casesMap[caseId]?.pending`; decision logs to session action log |
| React hydration error `#418` | Reading `sessionStorage` during SSR/initial render | Fixed: restore in mount `useEffect`, gate writes with `hydratedRef` |
| Fee flags missing older entries | `listWorkspaceAuditEvents` clamps limit to 500 | `/api/openui/fee-flags` reads at most the 500 most recent audit events |
| `NoSuchComponent` / partial enum warnings while streaming | Partial OpenUI Lang tokens mid-stream | Non-fatal `console.warn`; one repair pass on final invalid output |
| Huge conversation/memory payload | Context trimming limits | 12 messages (assistant ≤2500, user ≤1000), raw excerpt ≤220, checkpoint ≤6000, chat JSON ≤9000 |

---

## 5. Release Verification Checklist

- [ ] `npm run typecheck` passes
- [ ] `npm test` passes (21 test files)
- [ ] `npm run openui:smoke` → `SMOKE PASS`
- [ ] `npm run openui:smoke -- --live` → `SMOKE PASS` with an LLM configured
- [ ] Restart `scripts/start.mjs`; `.next/BUILD_ID` newer than all edited sources
- [ ] `/workspace/openui-live`: composer banner and History panel top edges aligned, 8px top / 16px left-right-bottom frame
- [ ] Create a prompt → conversation appears in History with work-based title; Stop → Continue resumes; Rename → auto-title no longer overwrites; Archive → Restore → Delete permanent
- [ ] Toggle light/dark theme; check rendered OpenUI components and History rows in both
