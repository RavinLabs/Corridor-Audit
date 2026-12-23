<p align="center">
  <img src="./public/banner.svg" alt="CorridorAudit - Cross-Border Settlement &amp; Hidden-Fee Forensics" width="100%" />
</p>

<p align="center">
  <strong>Cross-Border Settlement, FX Spread &amp; Hidden-Fee Forensics powered by Concurrent Mozaik Agents &amp; Live OpenUI Lang</strong>
</p>

<div align="center">

# 🏆 FIRST PLACE WINNER

![Hackathon Winner](https://img.shields.io/badge/JigJoy_AI_Hackathon_2026-1st_Place-D4AF37?style=for-the-badge)

### Black Friday AI Hackathon 2026

**CorridorAudit · Harness Club · Solo Developer**

152 Registered Builders · 49 Teams · 33 Projects

Awarded December 2026

[Official Hackathon Website](https://build.jigjoy.ai/)

</div>


<p align="center">
  <a href="https://www.burnthechat.com/">Burn The Chat (OpenUI Buildathon) · Application Track</a> ·
  Built on <code>@openuidev/react-lang@1.3.1</code> &amp; <code>@mozaik-ai/core@6.0.0</code> ·
  Integer Minor-Unit Calculations ·
  ECB Reference-Rate Comparison
</p>

---

## Burn The Chat: OpenUI Lang Integration

> **Stop reading payment audit essays. Answer with live, clickable UI.**

CorridorAudit pairs its **4+1 Mozaik reconciliation agents** (4 parallel specialists + 1 auditor) with a native **`@openuidev/react-lang`** streaming surface (**`OpenUI Live`** at `/workspace/openui-live`). Every reconciliation question is answered by your live configured LLM generating **OpenUI Lang** on the fly, rendering interactive React components while streaming.

```mermaid
flowchart LR
    U["Operator Question\n(Audit / FX / Compare / Approvals)"] --> API["/api/openui/stream\n(NDJSON)"]
    DB["CorridorAudit Cases\n(MT103 · CAMT.053 · CSV · Invoice)"] --> API
    API --> LLM["Live LLM Provider\n(NVIDIA · OpenAI · Gemini · Groq\nOpenRouter · Anthropic · Ollama)"]
    LLM -- "Thinking deltas" --> THINK["Reasoning Trace Panel\n(Real-time collapsible stream)"]
    LLM -- "OpenUI Lang stream" --> R["@openuidev/react-lang\n<Renderer isStreaming />"]
    R --> UI["Interactive Reconciliation UI\nVerdict · FX Bar · Fee Table\nClickable Evidence · Approval Gate"]
    UI -- "onAction" --> ACT["CaseInspectorModal · Fee Flags\n/api/breakpoints/[caseId]/resolve"]
```

### Custom OpenUI Lang Component Library ([`src/lib/openui-corridor.tsx`](./src/lib/openui-corridor.tsx))

The generated library exposes **106 model-callable components in 12 groups**: 86 unique upstream OpenUI general/chat components plus 20 CorridorAudit components. The model can choose charts, tables, forms, image and thumbnail cards, banners, connected process diagrams, factual infographics, and controlled theme palettes when they fit the request. It must use supplied facts for real cases and never invent image URLs or unsupported values. See the [complete component inventory](./docs/openui/component-library.md).

| Component | Purpose | Interactive Actions |
| :--- | :--- | :--- |
| **`AuditStack` / `AuditGrid`** | Responsive layout containers composed dynamically by the LLM | Supports nested OpenUI Lang trees |
| **`VerdictBanner`** | Headline case verdict (`REVIEW REQUIRED`, `OUR FEE VIOLATION`, `PASS`) + leakage KPI | Clickable case ID & verdict badge open the full **`CaseInspectorModal`** |
| **`MetricTile`** | Crisp KPI cards for invoiced, settled, charge bearer, and exceptions | Tone-aware dark & light themes |
| **`FxSpreadCard`** | Visual mid-market vs. applied rate bar (`0 bps` on same-currency pairs) | Shows threshold marker & hidden spread cost |
| **`FeeAuditTable`** | Expected vs. charged fee breakdown table | Click **`Flag`** on any row to mark for dispute (`flag_fee` action) |
| **`EvidenceList`** | Source-linked citations (`INVOICE`, `PLATFORM_CSV`, `MT103`, `CAMT053`) | Click any card to open source preview inspector or Raw Data Vault |
| **`CorridorBarChart`** | Ranked cross-corridor leakage comparison chart | Generated dynamically on multi-corridor questions |
| **`SettlementGateCard`** | Human-in-the-loop approval gate with audit note input | One-click **Approve / Reject & Open Dispute / Hold** (`resolve_breakpoint`) |
| **`CalloutNote`** | Concise rationale and recommended next steps | Tone-styled callout card |
| **`Thumbnail` / `Banner`** | Accessible image previews and prominent notices or feature highlights | Any image uses a supplied real URL |
| **`FlowDiagram` / `Infographic`** | Connected or branching process maps and compact visual summaries | Real-case details are grounded; sample data is labelled |
| **`ThemeFrame`** | Applies a consistent palette and spacing to a generated section | Six controlled palettes; no arbitrary CSS |
| **`Sparkline` / `ProgressBar` / `Heatmap` / `Gauge` / `VisualPlaceholder`** | Small visual summaries and decorative placeholders | Data-backed values or clearly marked placeholders |

### Key OpenUI Live Capabilities
- **100% live LLM generation (zero fallback templates):** Streams directly from your configured provider (`NVIDIA`, `OpenAI`, `Gemini`, `Groq`, `OpenRouter`, `Anthropic`, or local `Ollama`) with **real-time thinking/reasoning deltas**.
- **Interactive Live UI:** Review case evidence and use supported actions directly in the rendered interface.
- **Rich visual composition:** The model can select from the complete registered component library, including charts, tables, forms, images, thumbnails, banners, flows, infographics, and controlled palettes, when the request and available information support them.
- **Persistent conversations & History:** SQLite threads with work-based auto-naming (invoice ID · corridor · verdict status), grouped by Today / Previous 7 days / Older / Archived, with rename, archive/restore, and delete-permanent actions in an inline push panel.
- **Interruptible streaming:** Stop anytime and **Continue** from a 2-second-throttled partial output checkpoint with full conversation history.
- **Session state persistence:** Switching tabs or refreshing restores your prompt, reasoning trace, rendered UI, flagged count, and action log via `sessionStorage` (SSR-safe hydration).
- **Full Dark & Light themes** with `framer-motion` dropdown transitions, `WaveSpinner` running states, and an aligned 16px / 8px panel spacing contract.
- **Complete engineering docs:** [10-document OpenUI suite](./docs/openui/README.md) with architecture figures, Mermaid diagrams, tables, ADRs, API contracts, and the full 61-commit chronology.

### Quickstart (OpenUI Live)
```bash
git clone https://github.com/RavinLabs/Corridor-Audit.git
cd Corridor-Audit
npm install
npm run build && npm run start
```
Open **`http://127.0.0.1:1254/workspace/openui-live`** (and configure any LLM API key in **Settings > Providers**).

---

> [!NOTE]
> **Local Preview & Scope:** CorridorAudit is a local settlement-review workbench built with Next.js, SQLite (`node:sqlite`), and `@mozaik-ai/core`. It ingests supplied invoice, payout, and bank-record data, compares FX rates against public European Central Bank reference rates (`api.frankfurter.app`), and produces reviewable case verdicts and draft dispute letters. It does **not** transmit payments, authenticate source documents, or provide financial or legal advice. See [CHANGELOG.md](./CHANGELOG.md) and [Versioning Policy](./docs/VERSIONING.md).

---

## End-to-End Case Study & Architecture Blueprint

Read the complete technical & product Case Study in **[`docs/Case Study/`](./docs/Case%20Study/README.md)**:

| Case Study Module | What It Covers |
| :--- | :--- |
| **[Case Study Home](./docs/Case%20Study/README.md)** | Executive summary, navigation tiles & full blueprint |
| **[01 · Problem Statement](./docs/Case%20Study/01-problem-statement.md)** | How FX, fees, timing and incomplete records can affect cross-border payouts |
| **[02 · Data Ingestion & Raw Vault](./docs/Case%20Study/02-data-ingestion-and-raw-vault.md)** | 5 ingestion channels, integration adapters, SHA-256 digests & `raw_ingestions` |
| **[03 · System Architecture & Pipeline](./docs/Case%20Study/03-system-architecture-and-pipeline.md)** | Full Input → Vault → Mozaik → Gate → Output blueprint & sequence diagram |
| **[04 · Mozaik 4+1 Agent System](./docs/Case%20Study/04-mozaik-4-plus-1-agents.md)** | 4 concurrent specialists, conditional anomaly agent, follow-up auditor, `CorridorState` & breakpoints |
| **[05 · Financial Math & Algorithms](./docs/Case%20Study/05-algorithms-and-financial-math.md)** | Integer minor-unit math, Cent-Conservation Equation, FX bps & Mod-97 |
| **[06 · Outputs, Disputes & ROI](./docs/Case%20Study/06-outputs-disputes-and-roi.md)** | Worked `€5,000` EUR→USD example, dispute letters & B2C/B2B ROI |
| **[07 · Security, Hashing & Data Protection](./docs/Case%20Study/07-security-hashing-and-data-protection.md)** | Security boundaries, configurable webhook HMAC checks, SHA-256 fingerprints & data-protection controls |
| **[Implementation Architecture](./docs/ARCHITECTURE.md)** | Module-by-module codebase & runtime implementation notes |
| **[OpenUI Live Engineering Docs](./docs/openui/README.md)** | 10-document OpenUI suite: architecture, streaming protocol, conversations/checkpoints/History, layout & theming, APIs, operations, ADRs, 61-commit chronology, SVG figures |
| **[Developer Engineering Docs](./docs/developer/README.md)** | Full API reference (38 routes), 25-table SQLite schema, codebase module map, checkpoints & `.env`/security config |
| **[2-Minute Demo Guide](./docs/DEMO-GUIDE.md)** | Step-by-step walkthrough: sidebar drag-and-drop upload, live Mozaik stream, breakpoint & `.pdf`/`.csv`/`.txt`/`.json` preview |

![CorridorAudit Implementation Architecture Blueprint](./docs/Case%20Study/assets/architecture-blueprint.svg)

---

## What It Does

Global SMBs, remote freelancers (`Upwork` / `Wise` / `Payoneer`), and fintech merchants (`Stripe` / checkout) can incur cross-border payout costs from FX spreads, correspondent fees, repair fees, duplicate wires, and stripped remittance references. The amounts and causes vary by provider, corridor, contract, and source records; this application does not establish market-wide loss rates.

**CorridorAudit** ingests supplied invoices and bank/platform payout files (`.csv`, `.txt` SWIFT MT103, `.xml` ISO 20022 `camt.053`, `.pdf`, `.json`, receipt images `.png`/`.jpg`/`.jpeg`/`.webp` via Vision LLM + local `tesseract.js` OCR fallback, raw paste, webhooks, and `./data/inbox/` hot folder) and runs **four concurrent Mozaik specialist agents** (`TermsAgent`, `FxBenchmarkAgent`, `WireDetectiveAgent`, `DuplicateAnomalyAgent`), plus a follow-up auditor (`AuditorAgent`) (`@mozaik-ai/core@6.0.0`) with deterministic TypeScript calculations to:

1. Estimate **FX spread** against the European Central Bank (ECB) reference rate for the settlement value date when available, with bundled fallback rates where available.
2. Catch **unexpected fee deductions** (e.g., SWIFT `:71G:` receiver fees deducted when contract/wire specifies `:71A:OUR`).
3. Check **ISO 13616 IBAN Mod-97 checksums** and **SWIFT BIC format**, which may help identify malformed identifiers, plus **unexplained short-pay variances**. These checks do not validate account ownership or establish that a repair fee was caused by an identifier.
4. Match **orphaned wires** whose remittance reference (`:70:`) was stripped in transit using deterministic sender/date/amount scoring.
5. Flag possible **duplicate wires and supplied beneficiary account changes** with conditional `DuplicateAnomalyAgent` heuristic checks. These flags are not a fraud determination.
6. Calculate a **minor-unit reconciliation residual** (`ECB reference equivalent - estimated FX spread - normalized fees - normalized tax - net settled == unexplained variance`), attach structured `SourceRef[]` references, and pause selected risk-bearing finalization actions at an **interruptible Mozaik `InterceptionHandler` breakpoint** (`Approve`, `Reject & Steer`, `Stop`). A downloadable dispute-letter draft is produced only for applicable fee findings; it is not sent automatically.

---

## Multi-Agent Concurrency Architecture (`@mozaik-ai/core@6.0.0`)

```mermaid
flowchart LR
    IN["CSV / MT103 / CAMT.053 / PDF / Webhook"] -->|case.queued| BUS["Mozaik Runtime\nCorridorState (RuntimeState)"]
    BUS -->|parallel| A1["TermsAgent\n(Contract, IBAN, Tax, OUR)"]
    BUS -->|parallel| A2["FxBenchmarkAgent\n(ECB Rate & FX Spread)"]
    BUS -->|parallel| A3["WireDetectiveAgent\n(Fees & Orphan Match)"]
    BUS -.->|conditional parallel| A4["DuplicateAnomalyAgent\n(Duplicate & Account-Change Signals)"]
    A1 & A2 & A3 -->|required results| A5["AuditorAgent\n(Minor-Unit Cross-Check)"]
    A4 -.->|when triggered| A5
    A5 -->|finalize_settlement_action| BP["SettlementGateInterceptionHandler\n(Pause / Approve / Reject+Steer / Stop)"]
    BP --> OUT["3-Panel Workbench UI + Proof Overlay + Draft Dispute Letter (.txt)"]
```

### How Agents Run Concurrently
- All agents join a single shared `CorridorState` (`defineRuntime<CorridorState>()`).
- When `case.queued` fires, `TermsAgent`, `FxBenchmarkAgent`, `WireDetectiveAgent` (and `DuplicateAnomalyAgent` when duplicate/BEC triggers hit) wake **simultaneously** in non-blocking `runLoop(...)` executions and write into isolated per-role state slots (`termsByCaseId`, `fxByCaseId`, `wireByCaseId`, `anomalyByCaseId`).
- Once all expected specialist roles finish (`expectedRolesByCaseId`), **`AuditorAgent`** triggers, checks the minor-unit reconciliation and `SourceRef[]` structure, computes a comparison scenario, and may pause finalization via **`SettlementGateInterceptionHandler`** for an `OUR` fee discrepancy, unexplained variance, duplicate wire, or supplied account-change signal. Citation structure checks do not authenticate the underlying records.

---

## Quickstart

These steps run the app locally on your computer. The local loopback mode does not require a sign-in or an `.env` file. You can open the app without an LLM configured, but you must configure a working LLM provider before a case can run through the agents. Add a provider key in **System Settings**, or use Ollama if it is installed and running locally. Do not expose this local demo server to a public network.

### Prerequisites
- **Node.js 22.5 or later** (the app uses the built-in `node:sqlite` module)
- **npm** (included with Node.js)

### 1. Get the source and install dependencies

Run these commands from a terminal. On Windows, use PowerShell; on macOS or Linux, use a shell.

```bash
git clone https://github.com/sainibhaowal/Corridor-Audit.git
cd Corridor-Audit
npm ci
```

No `.env` setup is needed to launch the local app. To configure a provider through environment variables instead, copy the template and set the provider's key. PowerShell:

```powershell
Copy-Item .env.example .env
```

macOS or Linux:

```bash
cp .env.example .env
```

Alternatively, enter a provider key in **System Settings** after starting the app. A configured provider is required to complete the agent audit demo. Ollama can run locally if Ollama and a model are already installed and running.

Supported providers:

| Provider | `.env` Setting | Free Tier? |
|---|---|---|
| **NVIDIA NIM** | `LLM_PROVIDER=nvidia` + `NVIDIA_API_KEY=...` | Yes |
| **Google Gemini** | `LLM_PROVIDER=gemini` + `GEMINI_API_KEY=...` | Yes (AI Studio) |
| **Groq** | `LLM_PROVIDER=groq` + `GROQ_API_KEY=...` | Yes |
| **OpenRouter** | `LLM_PROVIDER=openrouter` + `OPENROUTER_API_KEY=...` | Yes (`:free`) |
| **OpenAI** | `OPENAI_API_KEY=...` *(auto-detected)* | Paid |
| **Anthropic** | `ANTHROPIC_API_KEY=...` *(auto-detected)* | Paid |
| **Ollama (Local)** | `LLM_PROVIDER=ollama` + `OLLAMA_MODEL=llama4:scout` | Free Local |

**Provider format coverage:**

| Provider | CSV | MT103 | CAMT.053 | JSON | PDF | Images |
|---|---|---|---|---|---|---|
| Wise | ✅ | ❌ | ❌ | ✅ | ✅ | ✅ |
| Stripe | ✅ | ❌ | ❌ | ✅ | ❌ | ❌ |
| SWIFT | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ |
| ISO 20022 | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ |
| PayPal | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Upwork | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Payoneer | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Bank CSV | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |

See [`docs/developer/env-and-security.md`](./docs/developer/env-and-security.md) for the complete `.env` reference.

### 2. Start the app

For development, run:

```bash
npm run dev
```

Open <http://127.0.0.1:1254>. The development server binds to loopback, and local mode lets you use the app without signing in. Keep the terminal open while using the app; press **Ctrl+C** there to stop it.

For a production build on your local machine, run `npm start`. The start script builds the app if no current production build exists, then serves it at <http://127.0.0.1:1254>. Use `npm start -- --no-open` to prevent it from opening a browser automatically.

### 3. Upload the included demo data

Drag and drop or upload from **Inbound Sources** / the left sidebar:

- **All 8 cases at once:** `dataset/corridor-audit-demo-cases.json`
- **One case at a time (paired JSON):** `dataset/upload-one-at-a-time/case-2026-*.json` (each file contains a paired synthetic invoice + payout/bank record for an end-to-end case)
- **Real-world raw formats (ready to drag-and-drop):** `dataset/real-world-formats/` (`swift-mt103-eur-our-violation.txt`, `wise-payouts-fx-spread.csv`, `iso20022-camt053-statement.xml`)
- **Individual provider fixtures:** `dataset/provider-source-files/` (CSV, SWIFT MT103, CAMT.053, PayPal, Upwork, Payoneer)

All demo data is synthetic and invented for demonstration. See [`dataset/README.md`](./dataset/README.md) for scenario details.

### ⚡ Quick Demo (30 seconds)

```bash
# 1. Start the app (in one terminal)
npm run dev

# 2. In another terminal, upload a case via API
curl -X POST http://127.0.0.1:1254/api/audit/upload \
  -H "Content-Type: application/json" \
  -d @dataset/upload-one-at-a-time/case-2026-001-wise-sha-fee.json

# 3. Open http://127.0.0.1:1254 → Live Agent Stream
#    Watch TermsAgent, FxBenchmarkAgent, WireDetectiveAgent, DuplicateAnomalyAgent run in parallel
#    Then AuditorAgent cross-checks and produces verdict
```

### 🛠 Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `No LLM provider configured` | No API key in System Settings | Open **System Settings** (bottom-left) → paste key → **Save** |
| `SSE Reconnecting…` in header | `/api/events` stream dropped | Check **Network tab** → `/api/events` → look for 500/401; restart `npm run dev` |
| Case stuck `Queued` | Provider key missing or invalid | Verify key in Settings; run `npm run cli -- dataset/upload-one-at-a-time/case-2026-001-wise-sha-fee.json` to test |
| `Configure LLM Key` banner stays | Model discovery failed | Check provider endpoint in Settings; ensure `NVIDIA_API_KEY`/`GEMINI_API_KEY` etc. are valid |
| PDF upload fails | ClamAV not configured | Local mode: auto-continues; Production: set `CLAMAV_SOCKET` or disable scan |
| `case.queued` fires but no agents start | Orchestrator not initialized | Check `/api/runtime/status` → `provider.mode` must be `live` |

### Useful project commands

```bash
npm run typecheck  # Runs TypeScript compiler check
npm test           # Runs unit and API tests
npm run build      # Builds Next.js production bundle
npm run cli -- <input-file>   # Runs a CLI audit against a supplied input file
```

---

## 🚀 GitHub Direct Usage (No Clone Needed)

```bash
# Run CLI audit directly from GitHub
npx github:sainibhaowal/Corridor-Audit dataset/upload-one-at-a-time/case-2026-001-wise-sha-fee.json

# Run web workbench directly from GitHub
npx github:sainibhaowal/Corridor-Audit dev
```

**No npm account needed** — runs directly from GitHub.

---

## 📋 8 Demo Cases — Pick Any

| File | Scenario | Expected Verdict |
|------|----------|------------------|
| `case-2026-001-wise-sha-fee.json` | Wise EUR payout, SHA fee clause | **CLEAN** (€10 platform fee) |
| `case-2026-002-our-fee-violation.json` | SWIFT MT103 OUR transfer with receiver fee | **RECOVERABLE_FEE_VIOLATION** (€25) |
| `case-2026-003-duplicate-detection.json` | Two identical MT103s for one invoice | **DUPLICATE_WIRE** |
| `case-2026-004-fx-spread.json` | Wise USD→EUR conversion with spread | **FX spread 25.3 bps** (€122.50 loss) |
| `case-2026-005-evidence-incomplete.json` | QuickBooks invoice, no payment evidence | **EVIDENCE_INCOMPLETE** |
| `case-2026-006-paypal-payout.json` | PayPal Express Checkout payout | Platform fee €247.50 (3.3%) |
| `case-2026-007-upwork-payout.json` | Upwork fixed-price + 10% service fee | Net €900 after €100 fee |
| `case-2026-008-stripe-payout.json` | Stripe payout with reconciliation detail | Payout net matches component sum |

All files in: `dataset/upload-one-at-a-time/case-2026-*.json`

---

## 📁 File Locations — Quick Reference

| What | Path |
|------|------|
| **8 Demo Cases (paired JSON)** | `dataset/upload-one-at-a-time/case-2026-*.json` |
| **Batch (all 8 at once)** | `dataset/corridor-audit-demo-cases.json` |
| **Raw Provider Formats** | `dataset/provider-source-files/*.csv, *.txt, *.xml` |
| **Real-World Format Specs** | `dataset/real-world-formats/*.csv, *.txt, *.xml` |
| **Dataset Overview** | `dataset/README.md` |

---

## 🛠 Troubleshooting

| Symptom | Cause | Fix |
|---------|-------|-----|
| `No LLM provider configured` | No API key in System Settings | Open **System Settings** (bottom-left) → paste key → **Save** |
| `SSE Reconnecting…` in header | `/api/events` stream dropped | Check **Network tab** → `/api/events` → look for 500/401; restart `npm run dev` |
| Case stuck `Queued` | Provider key missing or invalid | Verify key in Settings; run `npm run cli -- dataset/upload-one-at-a-time/case-2026-001-wise-sha-fee.json` to test |
| `Configure LLM Key` banner stays | Model discovery failed | Check provider endpoint in Settings; ensure `NVIDIA_API_KEY`/`GEMINI_API_KEY` etc. are valid |
| PDF upload fails | ClamAV not configured | Local mode: auto-continues; Production: set `CLAMAV_SOCKET` or disable scan |
| `case.queued` fires but no agents start | Orchestrator not initialized | Check `/api/runtime/status` → `provider.mode` must be `live` |

---

## Useful project commands
- **Public FX Benchmark:** Live [Frankfurter ECB API](https://api.frankfurter.app) (`0` API key required) with automatic fallback to `data/fallback-rates.json`.
- **Integer Minor-Unit Arithmetic:** Money calculations run in integer minor units (`src/core/money.ts`); FX conversion uses JavaScript `number` arithmetic with `Math.round`.
- **Important Boundaries:** The app does not authenticate source documents, verify account ownership, transmit funds, or provide financial/legal advice.

---

## License & Governance
- **License:** MIT — see [LICENSE](./LICENSE)
- **Third-Party Notices & Licenses:** [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)
- **Refresh the dependency license index:** Run `npm run licenses:update` after changing dependencies. Run `npm run licenses:check` to verify it; package creation runs this check automatically.
- **Security Policy:** [SECURITY.md](./SECURITY.md)
- **Contributing:** [CONTRIBUTING.md](./CONTRIBUTING.md)
- **Code of Conduct:** [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)
