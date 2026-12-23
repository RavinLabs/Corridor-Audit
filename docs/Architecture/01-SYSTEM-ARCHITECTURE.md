# 01 — System Architecture (Implemented)

> **Source:** [`src/runtime/corridor-runtime.ts`](../../src/runtime/corridor-runtime.ts) · [`src/runtime/agents/corridor-agents.ts`](../../src/runtime/agents/corridor-agents.ts) · [`src/runtime/interception/settlement-gate.ts`](../../src/runtime/interception/settlement-gate.ts)
> **Also:** [`../ARCHITECTURE.md`](../ARCHITECTURE.md) · [`../openui/02-system-architecture.md`](../openui/02-system-architecture.md)

---

## 1. Architectural Pattern: Event-Driven Parallel Swarm + Deterministic Core

`CorridorAudit` uses **Mozaik (`@mozaik-ai/core@6.0.0`)** as the agent orchestration layer, hosted in a single Node.js + TypeScript process. The same process also serves the web layer: **Next.js 15 (App Router)** with Tailwind CSS renders the workbench UI and 38 API route files under `src/app/api/**`. `npm start` runs `scripts/start.mjs`, which rebuilds the Next.js bundle when source inputs are newer than `.next/BUILD_ID`, then starts `next start -H <host> -p <port>` (default `127.0.0.1:1254`; `HOST`/`PORT` env, `--no-open` to skip the browser).

Unlike a sequential pipeline (`Step 1 -> Step 2 -> Step 3`), cases flow through a **shared `RuntimeState` + `SemanticEvent` bus** with per-case parallel specialists and a reactive auditor barrier.

```mermaid
flowchart TB
    IN["Inbound channels\nwebhook / email / CSV / MT103 / JSON uploads\n(ingestion -> case.queued)"] --> RT["Mozaik Runtime\nCorridorState (RuntimeState) + SemanticEvent bus"]
    RT --> PL["PHASE 0 · AuditorAgent planning\n(delegate_subagents: dynamic hiring)"]
    PL --> SP["PHASE 1 · Specialists in parallel\nTermsAgent / FxBenchmarkAgent / WireDetectiveAgent / DuplicateAnomalyAgent"]
    SP --> SPB["All hired roles done (expectedRolesByCaseId satisfied)"]
    SPB --> VF["PHASE 2 · AuditorAgent verification\nverify_settlement_balance / verify_citations_integrity / simulate_corridor_replay / finalize_settlement_action"]
    VF --> G["SettlementGateInterceptionHandler\n(risk_only default: pause on OUR violation / variance / duplicate)"]
    G --> OUT["AuditVerdict + artifacts\n(UI, terminal, reports, OpenUI Live view)"]
```

---

## 2. Shared State Design (`CorridorState extends RuntimeState`)

All agents read from and record structured, typed artifacts onto the shared `CorridorState` instance created via `defineRuntime<CorridorState>()` ([`src/runtime/corridor-runtime.ts`](../../src/runtime/corridor-runtime.ts)).

```ts
export class CorridorState extends RuntimeState {
  public batchId = "CORRIDOR-LIVE-BATCH"
  public rawInvoices: InvoiceInput[] = []
  public rawWires: WireOrBankInput[] = []
  public fxCache = new Map<string, FxRateRecord>()
  public casesById = new Map<string, SettlementCase>()

  // Parallel specialist synchronization (AuditorAgent reactive barrier)
  public expectedRolesByCaseId = new Map<string, Set<string>>()
  public findingsByRole = new Map<string, Set<string>>()
  public failedRolesByCaseId = new Map<string, Map<string, string>>()
  public rerunHistoryByCaseRole = new Map<string, string[]>()

  // Isolated per-role slots preventing race conditions across concurrent agents
  public termsByCaseId = new Map<string, TermsAssessment>()
  public fxByCaseId = new Map<string, FxAssessment>()
  public wireByCaseId = new Map<string, WireAssessment>()
  public anomalyByCaseId = new Map<string, AnomalyAssessment>()
  public auditByCaseId = new Map<string, AuditVerdict>()

  // Interruptible harness state
  public breakpointMode: "risk_only" | "step_tool" = "risk_only"
  public autoApproveBreakpoints = false
  public abortedCases = new Set<string>()
  public caseStageById = new Map<string, "planning" | "specialists" | "verification">()
  public pausedCheckpointsByCaseId = new Map<string, CasePauseCheckpoint>()
  public pendingApprovals = new Map<string, PendingBreakpointDecision>()
  public humanOverrideNotesByCaseId = new Map<string, string>()

  // Live SSE stream & chronological case trace
  public trajectoryByCaseId = new Map<string, TrajectoryEvent[]>()
  public ledgerEvents: Array<{ timestamp: string; caseId: string; summary: string; tone: "ok" | "warn" | "bad" }> = []
  public queueStats = { waiting: 0, active: 0, done: 0, failed: 0 }
}
```

### Why `CorridorState` Prevents Race Conditions

- Each case (`caseId`, e.g., `CASE-001`) has **isolated write slots** per agent (`termsByCaseId`, `fxByCaseId`, `wireByCaseId`, `anomalyByCaseId`), so parallel specialists execute simultaneously without overwriting each other's state.
- Each agent registers in `expectedRolesByCaseId`; the Auditor's `SituationSpecification` waits until **every** hired role has a finding in `findingsByRole` before entering the verification phase.
- Trajectory events (`tool.started`, `tool.completed`, `agent.queued`, `agent.started`, `phase.changed`, …) are broadcast to subscribers (SSE) and persisted per case.

### Case Phase Machine

```mermaid
stateDiagram-v2
    [*] --> planning
    planning --> specialists : delegate_subagents (Auditor hires roles)
    specialists --> verification : all expectedRolesByCaseId findings present
    verification --> [*]: audit.completed / audit.failed
    planning --> [*]: aborted by operator
    verification --> planning : targeted specialist re-run requested
```

---

## 3. Inter-Agent Verification & Breakpoint Gates

1. **Deterministic verification barrier:** the AuditorAgent calls `verify_settlement_balance`, `verify_citations_integrity`, `simulate_corridor_replay`, and `finalize_settlement_action` (see [03-AGENT-CONTRACTS-AND-TOOLS.md](03-AGENT-CONTRACTS-AND-TOOLS.md)) and checks the strict cent identity, `SourceRef` integrity, and the `:71A:OUR` violation rules.
2. **`SettlementGateInterceptionHandler`** (Mozaik `InterceptionHandler`):
   - **Default (`risk_only` mode):** pauses when `finalize_settlement_action` is invoked with `actionType === "FILE_OUR_FEE_DISPUTE"`, `Math.abs(unexplainedVarianceMinor) > 0`, a duplicate wire, or a vendor bank-account mismatch.
   - **Optional (`step_tool` mode):** pauses before any specialist/auditor tool call for step-by-step inspection.
   - **Operator actions:** `Approve`/`Continue` resumes the tool without restarting the loop; `Reject + Reason` injects an override `FunctionCallOutputItem` so the agent adapts; `Stop` aborts the case cleanly (`ABORTED_BY_OPERATOR`).
   - LLM provider failures classified as `rate_limit` or `provider_config` **pause the case run** (with retry-after and checkpoint) instead of failing it.
3. **LLM concurrency guard:** `MAX_CONCURRENT_LLM_CALLS=3` (env `MAX_CONCURRENT_LLM_CALLS`) bounds concurrent inference through an async semaphore; each agent turn is also capped at **12 tool calls** (instrumented wrapper in [`src/runtime/tools/instrument.ts`](../../src/runtime/tools/instrument.ts)).

---

## 4. Repository Structure (Implemented)

```text
corridor-audit/
├── src/
│   ├── app/                      # Next.js 15 App Router
│   │   ├── api/                  # 38 route files (cases, ingestions, integrations, webhooks,
│   │   │                         #   audit, audit-log, breakpoints, queue, report, settings,
│   │   │                         #   terminal, events, health, profile, runtime/status,
│   │   │                         #   auth/*, openui/*)
│   │   ├── design/, login/, workspace/[[...segments]]/
│   │   ├── globals.css, layout.tsx, middleware.ts
│   ├── cli.ts                    # Headless CLI (`npm run cli` -> node dist/cli.js)
│   ├── components/               # workbench UI, terminal, OpenUI Live view, UI primitives
│   ├── core/                     # money.ts, types.ts, db/ (schema, database, backup),
│   │   │                         #   parsers/ (mt103, camt053, csv, pdf, ocr),
│   │   │                         #   ingest/, fx/, llm/providers.ts, policies/, reports/,
│   │   │                         #   security/ (vault, auth, malware scan, webhook signing)
│   ├── lib/                     # OpenUI Lang component library (openui-corridor.tsx,
│   │                             #   86 upstream + 20 app components, 106-component spec)
│   ├── runtime/                 # corridor-runtime.ts, orchestrator.ts,
│   │   │                       #   agents/ (corridor-agents.ts, agent-prompts.ts,
│   │   │                       #    trajectory-observer.ts), tools/ (22 tools),
│   │   │                       #   interception/ (settlement-gate.ts, human-override.ts),
│   │   │                       #   workers/ (durable queue, sync, approval expiry),
│   │   │                       #   trajectory-context.ts
│   └── web/                     # Standalone landing page (`npm run dev:web`, port 3001)
├── tests/                       # 21 test files
├── scripts/                     # start.mjs, esbuild-build.mjs, generate-openui-spec.mjs,
│                                # openui-smoke.mjs
├── docs/                        # ARCHITECTURE.md, developer/, openui/, Architecture/
├── data/                        # SQLite DB (data/corridoraudit.db), vault key, inbox
├── .env.example, package.json, next.config.mjs, tailwind.config.ts, tsconfig.json
```

---

## 5. Key Source References

| Topic | Source |
|---|---|
| Runtime + `CorridorState` | [`src/runtime/corridor-runtime.ts`](../../src/runtime/corridor-runtime.ts) |
| Agent creation, delegation, verification barrier | [`src/runtime/agents/corridor-agents.ts`](../../src/runtime/agents/corridor-agents.ts) |
| Agent prompts | [`src/runtime/agents/agent-prompts.ts`](../../src/runtime/agents/agent-prompts.ts) |
| Breakpoint gate | [`src/runtime/interception/settlement-gate.ts`](../../src/runtime/interception/settlement-gate.ts) |
| Human override | [`src/runtime/interception/human-override.ts`](../../src/runtime/interception/human-override.ts) |
| Trajectory observer (SSE) | [`src/runtime/agents/trajectory-observer.ts`](../../src/runtime/agents/trajectory-observer.ts) |
| Deterministic tools (22) | [`src/runtime/tools/`](../../src/runtime/tools/) |
| Money math | [`src/core/money.ts`](../../src/core/money.ts) |
| Provider routing & retries | [`src/core/llm/providers.ts`](../../src/core/llm/providers.ts) |
| Web/API layer | [`src/app/api/`](../../src/app/api/) · [`src/app/workspace/`](../../src/app/workspace/) · [`src/components/openui-live-view.tsx`](../../src/components/openui-live-view.tsx) |
