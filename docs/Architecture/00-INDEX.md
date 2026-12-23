# CorridorAudit — Master Architecture Index

> **Project Name:** `CorridorAudit`
> **Tagline:** Cross-Border Settlement, FX Spread & Hidden-Fee Forensics powered by Concurrent Mozaik Agents
> **Target Track:** JigJoy Black Friday AI Hackathon — *Agents in Finance*
> **Status:** Implemented. The pre-kickoff blueprint in these files has been reconciled against the implemented system (Next.js 15 + Mozaik 4+1 agents + SQLite + OpenUI Live). The authoritative, up-to-date descriptions live in [`../ARCHITECTURE.md`](../ARCHITECTURE.md) and the 10-document OpenUI suite in [`../openui/README.md`](../openui/README.md).

---

## 1. Problem Statement

Global SMBs, exporters, SaaS companies, and remote contractors lose **3% to 10%** of cross-border invoice value in transit due to:

1. **Hidden bank FX spread markups** (e.g., settling at a worse rate than the official ECB mid-market rate on the settlement date).
2. **Unexpected intermediary "lifting fees"** and **wrongful deductions on `OUR` wires** (SWIFT `:71A:OUR` mandates the sender covers all fees, yet receiving/intermediary banks still deduct `:71G:` fees).
3. **ISO 20022 / formatting "repair fees"** (`$15–$40+` per wire).
4. **Stripped remittance references** (`:70:` truncated/missing), leaving finance teams with orphaned bank deposits they cannot match to open invoices.

`CorridorAudit` deploys **up to 5 concurrent Mozaik agents** (`@mozaik-ai/core@6.0.0`): 4 specialist investigators (TermsAgent, FxBenchmarkAgent, WireDetectiveAgent, DuplicateAnomalyAgent) running in parallel, plus 1 reactive AuditorAgent that cross-checks every case once all hired roles finish. All money math runs in **22 deterministic integer-cents TypeScript tools** (zero LLM mental arithmetic), backed by **official European Central Bank (ECB) historical rates** (`api.frankfurter.app` + bundled offline cache), and the web layer adds a live **OpenUI Lang** streaming surface (`@openui-live`, `/workspace/openui-live`).

---

## 2. Implemented Capability Snapshot

| Capability | Implemented value |
|---|---|
| Mozaik agents | 4 specialist agents + 1 auditor (`TermsAgent`, `FxBenchmarkAgent`, `WireDetectiveAgent`, `DuplicateAnomalyAgent`, `AuditorAgent`) |
| Deterministic tools | **22** (Terms 5, FX 4, Wire 4, Anomaly 3, Auditor 6) |
| LLM provider families | **7** (NVIDIA, OpenAI, Gemini, Groq, OpenRouter, Anthropic, Ollama) via `DynamicEndpointRouter` |
| Database | **25** SQLite tables (WAL mode), AES-256-GCM encrypted columns |
| API surface | **38** route files under `src/app/api/**` (incl. 5 OpenUI route files) |
| Test suite | **21** test files (`npm test`) + OpenUI spec/smoke gates (`npm run openui:spec`, `npm run openui:smoke`) |
| OpenUI Live | **106** spec components in **12** groups (86 unique upstream general/chat components + 20 app-specific components) |
| Runtime controls | `MAX_CONCURRENT_LLM_CALLS=3`, 4-attempt inference retries, 90 s default request timeout, stop/continue checkpoints, breakpoint gate (`risk_only` / `step_tool`), fee-flag audit events |

---

## 3. How Every Feature Maps to the 100-Point Rubric

| Criterion | Weight | How `CorridorAudit` Wins Full Marks |
|---|---|---|
| **Useful** | **30 pts** | Solves a real 3–10% cash leak for any international business or freelancer. Includes 1-click realistic scenarios **and** custom Invoice/Bank CSV + SWIFT MT103 upload. Plain-English executive summary + downloadable fee-dispute claim. |
| **Multi-agent design on Mozaik** | **30 pts** | 4 specialist agents fire **in parallel** on the same shared `CorridorState` event bus (dynamic hiring via `delegate_subagents`); 1 `AuditorAgent` independently cross-checks all hired roles against raw data; Mozaik `InterceptionHandler` provides full interruptible harness control (`Pause`, `Inspect`, `Approve`, `Reject + Reason`, `Stop`) on recoverable fee disputes (`OUR` violations), duplicates, or unresolved cent variances. |
| **It works** | **25 pts** | Single command (`npm install && npm start`) boots the Next.js production server (port **1254**), the local SQLite-backed runtime, the workbench UI, the CLI, and the OpenUI Live view. Bundles synthetic datasets + offline ECB FX fallback + universal `.env` & UI multi-provider LLM config (NVIDIA, OpenAI, Gemini, Anthropic, Groq, OpenRouter, Ollama). |
| **Care with financial data** | **15 pts** | **Zero LLM arithmetic** — all calculations run in integer-cents TypeScript tools. Every reported cent carries a clickable `SourceRef` (`INV-...`, `MT103 :71G:`, `ECB ...`). Synthetic data only + clear "Not financial or legal advice" notice. |

---

## 4. Architecture Documents in This Folder

| File | Contents |
|---|---|
| [00-INDEX.md](00-INDEX.md) | This index: problem statement, implemented capability snapshot, rubric mapping |
| [01-SYSTEM-ARCHITECTURE.md](01-SYSTEM-ARCHITECTURE.md) | Implemented system topology: Next.js 15 web layer, Mozaik runtime, 4+1 agent swarm, shared `CorridorState`, phases, breakpoint gates, repository structure |
| [02-DATA-SCHEMAS-AND-MATH.md](02-DATA-SCHEMAS-AND-MATH.md) | Integer-minor-units money rules, input formats & parsers, ingest limits, reconciliation formulas, SQLite schema summary |
| [03-AGENT-CONTRACTS-AND-TOOLS.md](03-AGENT-CONTRACTS-AND-TOOLS.md) | Exact inventory of all 22 deterministic tools, agent roster, prompt contracts, instrumentation limits |
| [04-MULTI-PROVIDER-LLM-SPEC.md](04-MULTI-PROVIDER-LLM-SPEC.md) | 7 provider families with defaults/base URLs/env vars, `DynamicEndpointRouter` retry/timeout/cooldown/model-discovery behavior |
| [05-UI-API-AND-38H-BUILD-PLAN.md](05-UI-API-AND-38H-BUILD-PLAN.md) | Next.js UI, all 38 API route files, start/build model, OpenUI Live view, delivery history (versions & commits) |
| [06-UI-DESIGN-SYSTEM.md](06-UI-DESIGN-SYSTEM.md) | Design tokens (Tailwind + `globals.css`), workbench geometry, OpenUI Live layout contract, dark/light parity |
| [07-PROMPT-ENGINEERING-SPEC.md](07-PROMPT-ENGINEERING-SPEC.md) | Production agent prompts, universal guardrails, tool-call limits, OpenUI Lang system prompt |
| [08-MOZAIK-SDK-6-AND-EXAMPLES-CHEATSHEET.md](08-MOZAIK-SDK-6-AND-EXAMPLES-CHEATSHEET.md) | Verified `@mozaik-ai/core@6.0.0` usage across `src/`, `mozaik-examples` mapping, deprecated package decisions |

> Full authoritative references: [`../ARCHITECTURE.md`](../ARCHITECTURE.md), [`../developer/README.md`](../developer/README.md) (API reference, database schema, module map), and the complete OpenUI engineering suite in [`../openui/README.md`](../openui/README.md).

---

## 5. Hard Rules Guardrails (Verified)

- **Mozaik Primary:** `@mozaik-ai/core` (`defineRuntime`, `RuntimeState`, `createAgent`, `SituationHandler`, `runLoop`, `InterceptionHandler`, `Tool`) is the sole agent orchestration layer.
- **Concurrency:** Up to 5 distinct `Agent` participants run concurrently in shared `CorridorState` (4 parallel specialists + 1 reactive auditor); LLM calls are additionally bounded by the `MAX_CONCURRENT_LLM_CALLS=3` semaphore.
- **Data Rule:** Synthetic & public ECB data only. Zero real customer data, zero real accounts, zero real money movement, zero invented numbers.
