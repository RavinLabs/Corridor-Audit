# 07 · Engineering Decisions (ADR Log)

**Scope:** Architectural and UI decisions made from `b4ba903` through the 2026-12-22 layout alignment.
**Format:** Context → Decision → Rationale → Trade-off / Consequence.

---

## ADR Index

| ADR | Decision | Commit(s) | Status |
| :--- | :--- | :--- | :--- |
| [ADR-01](#adr-01-zero-fallback-templates) | Zero fallback templates; 100% live LLM generation | `4c51982`, `cdb04ed` | Accepted |
| [ADR-02](#adr-02-uncapped-reasoning-and-single-shot-length) | Uncapped reasoning and proportionate single-shot length | `f0a234d`, `92bc6ee`, `ef70f9b` | Accepted |
| [ADR-03](#adr-03-one-pass-validation-repair) | One-pass OpenUI Lang validation repair | `b3ec974` | Accepted |
| [ADR-04](#adr-04-sqlite-conversation-and-checkpoint-persistence) | SQLite conversation, message, and checkpoint tables | `e6cd090`, `81f2a63`, `33e366f` | Accepted |
| [ADR-05](#adr-05-work-based-auto-naming-with-manual-override) | Work-based auto-naming with permanent manual-rename guard | `18edc04` | Accepted |
| [ADR-06](#adr-06-inline-push-panel-over-portal-overlay) | Inline push panel over portal/overlay for History | `a59f7ed` → `1c4a781` | Accepted |
| [ADR-07](#adr-07-exact-spacing-frame-and-sticky-composer) | 16px horizontal/bottom frame, 8px top, `sticky top-0` | `b1c29df`, `d158df3`, layout passes 1–4 | Accepted |
| [ADR-08](#adr-08-explicit-light-theme-overrides) | Explicit `[class~="..."]` light-theme remaps | `c7ceaad`, `a0543ef` | Accepted |
| [ADR-09](#adr-09-generated-spec-and-smoke-gate) | Generated component spec + offline/live smoke gate | `b3ec974` | Accepted |
| [ADR-10](#adr-10-fee-flags-in-append-only-audit-log) | Fee flags in append-only SHA-256 audit log | `d40ae8a`, `33e366f` | Accepted |

---

## ADR-01: Zero Fallback Templates

- **Context:** Early streaming (`cdb04ed`) had an automatic fallback to hardcoded layouts if the LLM was unavailable, which could present fabricated or stale reconciliation findings as live analysis.
- **Decision:** The configured provider generates OpenUI Lang for the single Live UI surface; there is no plain Markdown chat renderer or substitute template. Any provider or validation failure emits `{ type: "error", message }`.
- **Rationale:** Financial forensics demands that displayed claims be traceable to actual case evidence; a template fallback would violate the fact-grounding rule.
- **Trade-off:** OpenUI Live is unusable without a configured provider, by design. The error banner states this explicitly.

## ADR-02: Uncapped Reasoning and Proportionate Single-Shot Length

- **Context:** Reasoning models (`nvidia/nemotron-3.5-super-vl-120b-a12b`) were being cut off by artificial timeouts and `max_tokens` caps (`5dae2e5`).
- **Decision:** Removed client timeouts and self-imposed output caps; only Anthropic's mandatory `max_tokens: 16000` remains. Prompt engineering requests one complete, proportionate response without filler.
- **Rationale:** Lets the provider decide completion length while discouraging bloated single-shot responses.
- **Trade-off:** A misbehaving provider can run longer; `AbortController` Stop and `finish_reason` visibility provide operator control.

## ADR-03: One-Pass Validation Repair

- **Context:** LLMs occasionally wrap programs in markdown fences, omit `root =`, or emit partial enum tokens during streaming.
- **Decision:** `stripMarkdownFences` + `createStreamingParser(spec.schema, spec.root)` validation, followed by **exactly one** repair pass with ≤20 formatted errors; accept repair only if error count does not increase and incompleteness does not worsen.
- **Rationale:** Bounded recovery handles transient syntax errors without infinite provider loops or cost blowups. Partial streaming enum warnings are logged via `console.warn` rather than blocking.
- **Trade-off:** Structurally invalid output still yields an explicit `error` frame.

## ADR-04: SQLite Conversation and Checkpoint Persistence

- **Context:** `sessionStorage` preserved view state across tab switches but lost threads across browsers and could not supply LLM conversation memory or resume interrupted streams.
- **Decision:** Added 3 workspace-scoped tables (`openui_conversations`, `openui_messages`, `openui_checkpoints`) with `ON DELETE CASCADE`, plus 13 `CorridorDatabase` methods and 4 REST endpoints. Checkpoints are throttled to 2,000 ms and deleted on successful completion.
- **Rationale:** Reuses the existing `node:sqlite` `DatabaseSync` engine, WAL backup, workspace isolation, and AES-256-GCM vault infrastructure without introducing a new datastore.
- **Trade-off:** Sequential `seq` per conversation and a 500-message GET cap bound memory; conversation history passed to the LLM is limited to 12 messages with per-message clipping.

## ADR-05: Work-Based Auto-Naming with Manual Override

- **Context:** First-prompt excerpts produced opaque titles like `"Audit this case..."`, while naive renaming could clobber deliberate operator titles.
- **Decision:** Derive titles from invoice ID + corridor + verdict status of the attached case (or a cleaned word-boundary prompt excerpt when no case is present); refine when the server resolves `caseId`; permanently suppress auto-renaming once `commitRename` adds the ID to `manualTitleIdsRef`.
- **Rationale:** Titles reflect the actual settlement work and remain stable; operator edits always win.
- **Trade-off:** Client-side derivation logic must stay in sync with case fields (`terms.invoiceId`, `verdict.invoiceId`, `corridor`, `verdict.status`) and `CASE_STATUS_LABELS`.

## ADR-06: Inline Push Panel over Portal Overlay

- **Context:** Six layout iterations (`a59f7ed`, `0ed044e`, `412717f`, `274f25e`, `2818927`, `dcbe778`, `1c4a781`) investigated fixed overlays, portals, and full-height drawers. Overlays risked obscuring the composer or colliding with the resizable terminal header.
- **Decision:** History is an inline flex child beside the middle column (`flex h-full w-full gap-4`), with `overflow-hidden rounded-2xl`, `motion-safe:animate-[history-drawer-in/out_.3s]`, and its own internal list scroll (`min-h-0 flex-1 overflow-y-auto overscroll-contain`).
- **Rationale:** Push-panel semantics guarantee the middle column is never covered, the terminal header stays on top, and both panes share a single height-constrained root.
- **Trade-off:** Opening History narrows the middle column; `d158df3` removed the `max-w-6xl` cap while open so the remaining width is fully used.

## ADR-07: Exact Spacing Frame and Sticky Composer

- **Context:** Visual misalignment appeared between the History panel and composer banner: a 44px bottom strip (`b1c29df`), extra right-side dead space (`d158df3`), unequal left gap (21–33px), a 12px `sticky top-3` offset on the composer, and a 12px bottom vs 8px top mismatch.
- **Decision:**
  - Left gap: `has-[aside]:pl-[7px]` on the center scroll container → `gap-2` 8px + `<main>` 1px border + 7px = **16px** (matching `gap-4` on the right).
  - Top gap: `pt-2` (**8px**) on the center scroll container, `sticky top-0` on the composer, no negative margin on `<aside>` → both top edges aligned and compact.
  - Bottom gap: `pb-4` (**16px**), with `pb-3` inside both the History list and middle inner column to align internal content bottoms.
- **Rationale:** A symmetric 16px left/right/bottom frame with a deliberately tighter equal 8px top produces balanced visual weight without dead strips.
- **Trade-off:** `:has(aside)` requires a modern browser (Chrome 105+, Safari 15.4+, Firefox 121+). The CSS selector is higher specificity than `md:px-5`/`lg:px-6`, so `padding-left: 7px` applies at all breakpoints.

## ADR-08: Explicit Light-Theme Overrides

- **Context:** Workbench surfaces use hard-coded dark Tailwind arbitrary classes (`bg-[#080d12]`, `border-[#1c2a33]`, etc.), which `@openuidev/react-ui` CSS variables alone cannot remap.
- **Decision:** Sync 21 library tokens from `html[data-theme]`, then add explicit `[class~="..."] !important` remaps for backgrounds, borders, text contrast, and gradients, including a readable user-bubble fix (`a59f7ed`).
- **Rationale:** Full dark/light parity without refactoring every dark-hex utility across 27 component files.
- **Trade-off:** New dark-hex classes must be added to `globals.css` when introduced; `tailwind.config.ts` content globs exclude `src/lib`.

## ADR-09: Generated Spec and Smoke Gate

- **Context:** Hand-maintained component descriptions drifted from the runtime library, and LLM-generated programs could silently break on schema changes.
- **Decision:** Pin `@openuidev/*` versions exactly (`1.3.1`, `1.3.1`, `0.20.7`), generate `src/lib/openui-library-spec.json` via `corridorOpenUILibrary.toSpec()`, and gate changes with `npm run openui:smoke` (spec drift + 4 valid offline parser fixtures + 1 invalid-program check). Optional live mode currently checks 3 generation prompts.
- **Current library:** The generated spec contains 106 components in 12 groups: 86 unique upstream components from the general and chat model libraries plus 20 app-specific settlement and visual components. `Stack` is the root. The shared `Card` registration combines the general layout props with the chat source strip.
- **Rationale:** Deterministic spec/parser validation before provider calls; deterministic CI verification without LLM cost.
- **Trade-off:** Adding a component requires regenerating the committed spec artifact.

## ADR-10: Fee Flags in Append-Only Audit Log

- **Context:** Fee dispute flags are compliance-relevant actions that must be auditable and tamper-evident.
- **Decision:** Store flags as `openui.fee_flag` events in `workspace_audit_log` (SHA-256 chained, `previous_hash` seeded with `"GENESIS"`, 4 KB metadata cap), deriving current state by replaying events keyed by `${caseId}:${item}`.
- **Rationale:** Reuses the production audit chain without a separate mutable flags table.
- **Trade-off:** `listWorkspaceAuditEvents` clamps `limit` to 500, so `GET /api/openui/fee-flags` replays at most the 500 most recent audit events.

---

## Known Limitations & Follow-Up Candidates

| Area | Limitation | Potential Improvement |
| :--- | :--- | :--- |
| Shared orchestrator stream | `/api/openui/stream` is not `workspaceScoped`; Cognito non-default workspaces receive `503` | Pass explicit workspace context into orchestrator case resolution |
| Fee-flag replay | 500-event clamp | Dedicated indexed flag table or higher audit replay bound |
| Conversation memory | 12 messages, assistant ≤2500 / user ≤1000 chars | Token-budget-aware summarization |
| Dead prop | `onOpenFlaggedPanel` declared in `OpenUILiveViewProps` but unused | Wire to composer or remove |
| Auto-start ref | `autoStartedRef` set in effect without calling `runStream` | Remove or implement explicit auto-start |
| Layout selectors | `:has(aside)` browser dependency | Lift `historyOpen` state to host for explicit class |
