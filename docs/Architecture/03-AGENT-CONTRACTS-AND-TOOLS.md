# 03 — Agent Contracts, 22 Deterministic Tools & Breakpoint Gates

All agents extend Mozaik's `Agent` via `createAgent(...)` and join the same `CorridorState` runtime (`defineRuntime<CorridorState>()`). Every calculation, validation, and external lookup runs through **22 real deterministic TypeScript tools** (Terms 5, FX 4, Wire 4, Anomaly 3, Auditor 6) — zero LLM mental arithmetic.

---

## 1. Pluggable Agent Roster (No Hardcoded Pipeline)

Instead of hardcoding a fixed sequential pipeline, agents claim cases via Mozaik `SituationSpecification` rules (`expectedRolesByCaseId` + `findingsByRole` in `CorridorState`):

| # | Agent Name | Activation Mode | Role & Responsibilities | Emits |
|---|---|---|---|---|
| **1** | `TermsAgent` | Always (parallel) | Reads invoice, validates IBAN/BIC checksums, computes tax withholding, checks `OUR/SHA/BEN` obligation | `terms.ready` |
| **2** | `FxBenchmarkAgent` | Always (parallel) | Fetches live ECB rate (`api.frankfurter.app` + offline cache), computes FX spread & benchmarks corridor costs | `fx.ready` |
| **3** | `WireDetectiveAgent` | Always (parallel) | Parses SWIFT MT103 / CSV / CAMT / Upwork-Stripe-Wise payouts, isolates `:71F:/:71G:`/repair/platform fees, matches stripped-`:70:` orphan wires | `wire.ready` |
| **4** | `DuplicateAnomalyAgent` | Conditional (parallel when triggered) | Wakes up when >1 wire matches an invoice/48h window or vendor bank account changes (BEC risk) | `anomaly.ready` |
| **5** | `AuditorAgent` | Gatekeeper (wakes once all claimed roles finish) | Cross-checks all agents against raw data, verifies integer-cents balance & `SourceRef` integrity, simulates optimal route replay, triggers Breakpoint Gate | `audit.completed` / `audit.blocked` |

> **Rate-Limit Guardrail:** Cases trigger via `case.queued` through a `MAX_CONCURRENT_LLM_CALLS=3` semaphore so parallel agents run concurrently per case without tripping free-tier `429` limits.

---

## 2. Complete Inventory of 22 Deterministic Finance Tools

Every tool validates inputs with **Zod**, runs pure deterministic TypeScript logic, returns structured JSON + `SourceRef[]`, and logs an expandable trace step via `TrajectoryObserver`.

### A. Terms, Identity, Invoice Math & Tax Tools (`TermsAgent`)
1. **`get_invoice_record({ caseId })`**
   Loads raw `InvoiceInput` + field-level `SourceRef`s (`[INV:<id>:<field>]`).
2. **`verify_invoice_line_items({ caseId })`**
   Recomputes `sum(qty * unitPriceMinor) + taxMinor - discountMinor === expectedAmountMinor` to catch vendor invoice arithmetic errors before settlement.
3. **`validate_iban_bic_format({ iban?, bic? })`**
   Runs deterministic **ISO 13616 IBAN Mod-97 checksum** and **ISO 9362 SWIFT/BIC structure validation** to detect formatting errors that cause `$15–$40+` ISO 20022 repair fees.
4. **`compute_tax_withholding({ grossMinor, currency, withholdingTaxRateBps })`**
   Calculates exact integer-cents tax withholding (`Math.round(grossMinor * bps / 10000)`).
5. **`evaluate_fee_clause({ invoiceBearer, wireBearer, receiverChargesCount })`**
   Compares contracted bearer (`OUR`/`SHA`/`BEN`) against actual wire `:71A:` and flags contract breaches.

### B. FX, Currency Scale & Corridor Benchmark Tools (`FxBenchmarkAgent`)
6. **`fetch_ecb_mid_market_rate({ fromCurrency, toCurrency, valueDate })`**
   Queries live public `https://api.frankfurter.app/{date}?from={from}&to={to}` (5s timeout, automatic fallback to `data/fallback-rates.json`), returning `{ rate, ecbRateDate, source, sourceUrl }`.
7. **`normalize_currency_amount({ amountMinor, fromCurrency, toCurrency, rate })`**
   Safely converts integer minor units across different decimal exponents (e.g. `JPY` 0-decimal, `USD/EUR` 2-decimal, `KWD/BHD` 3-decimal) with zero float drift.
8. **`compute_fx_spread_minor({ instructedAmountMinor, instructedCurrency, settledCurrency, bankImpliedGrossMinor, midMarketRate })`**
   Computes exact `midMarketExpectedMinor`, `fxSpreadLossMinor`, and `fxSpreadBps` in integer minor units.
9. **`benchmark_corridor_fees({ corridor, channel, actualFeeMinor, grossMinor })`**
   Benchmarks actual wire/platform fees & FX spread against transparent reference corridor ranges (used for Corridor Leak Replay).

### C. Wire, Platform Payout & Orphan-Matching Tools (`WireDetectiveAgent`)
10. **`parse_wire_record({ caseId })`**
    Parses raw SWIFT MT103 (`:20:`, `:32A:`, `:33B:`, `:36:`, `:50K:`, `:59:`, `:70:`, `:71A:`, `:71F:`, `:71G:`), ISO 20022 `camt.053`/`pacs.008` XML, bank/platform CSV (`Upwork`, `Stripe`, `Wise`, `PayPal`), or PDF text extracts with exact `SourceRef`s.
11. **`detect_repair_and_lifting_fees({ wireId, midMarketRate? })`**
    Separates `:71F:` sender fees, `:71G:` receiver lifting fees, ISO 20022 repair fees, and platform withdrawal fees—normalizing foreign-currency fees into `settledCurrency` via ECB rate.
12. **`match_orphan_wire({ wireId })`**
    When `:70:`/memo is missing, scores open invoices deterministically by sender token overlap, value-date window (`0–7` days), and net-amount corridor tolerance (`0–10%`).
13. **`reconcile_split_payments({ invoiceId })`**
    Aggregates multiple partial wires/installments matching one invoice and computes cumulative settled amount vs. expected amount to exact minor units.

### D. Duplicate, BEC & Compliance Guard Tools (`DuplicateAnomalyAgent`)
14. **`scan_duplicate_wires({ caseId })`**
    Checks all wires in `CorridorState` for duplicate invoice references, duplicate amount+sender within 48h, or split-installment anomalies.
15. **`check_vendor_bank_change({ vendorName, wireAccountRef, expectedAccountRef? })`**
    Flags sudden vendor IBAN/account mismatches (Business Email Compromise risk signal).
16. **`screen_corridor_compliance({ caseId })`**
    Checks deterministic compliance rules (round-number structuring near reporting thresholds, weekend/off-hours wire anomalies, and synthetic watchlist tags).

### E. Cent-Proof Audit, Replay, Action & Orchestration Tools (`AuditorAgent`)
17. **`verify_settlement_balance({ caseId })`**
    Recomputes the strict accounting identity in integer minor units:
    `midMarketExpectedMinor - fxSpreadLossMinor - normalizedDeductedFeesMinor - withholdingTaxMinor - settledAmountMinor === unexplainedVarianceMinor`.
18. **`verify_citations_integrity({ caseId })`**
    Audits all numbers reported by specialist agents against `SourceRef` records in `CorridorState`; sets `citationAuditPassed: false` if any number lacks a valid source.
19. **`simulate_corridor_replay({ caseId })`**
    Computes exact `actualNetMinor` vs `optimalTransparentNetMinor` and recoverable/preventable savings (`savingsMinor`, `savingsPct`).
20. **`finalize_settlement_action({ caseId, actionType, recoverableMinor, currency, summary, disputeDraft })`**
    Records final `AuditVerdict` and dispute claim draft (`CLOSE_CLEAN`, `FILE_OUR_FEE_DISPUTE`, `ESCALATE_VARIANCE`). **Guarded by `SettlementGateInterceptionHandler`!**
21. **`delegate_subagents({ caseId, roles, rationale })`**
    Dynamically hires specialist subagents (roles chosen from `"terms"`, `"fx"`, `"wire"`, `"anomaly"`). The Auditor then stops its turn and waits for the reactive barrier (all hired roles present in `expectedRolesByCaseId` and `findingsByRole`).
22. **`rerun_specialist_agent({ caseId, role, feedback, attempt })`**
    Targeted single-specialist re-run (used by Auditor feedback); the specialist re-executes its mandatory deterministic tool workflow with the feedback.

> **Instrumentation:** every tool is wrapped by `instrumentTools` ([`src/runtime/tools/instrument.ts`](../../src/runtime/tools/instrument.ts)) to stream `tool.started` / `tool.completed` trajectory events (args, result JSON, duration, `SourceRef`s) into the Middle Panel, and each agent turn is capped at **12 tool calls**.

---

## 3. Mozaik `InterceptionHandler` (`SettlementGateInterceptionHandler`)

1. **`isSatisfiedBy(transition)`:**
   Triggers on `nextStateId === "function_call"` when:
   * **Always on Risk (`risk_only` mode — default):** Tool is `finalize_settlement_action` AND (`actionType === "FILE_OUR_FEE_DISPUTE"` OR `Math.abs(unexplainedVarianceMinor) > 0` OR `duplicateWireDetected === true` OR vendor IBAN mismatch flagged).
   * **Optional Step Debugger (`step_tool` mode — toggleable in UI):** Pauses before any specialist or auditor tool call so judges/operators can inspect arguments and step forward interactively.
2. **`handle(transition)` (Full Interruptible Harness Actions):**
   * Emits `breakpoint.paused` via SSE to the Middle Panel inline Approval Card with plain-English explanation + tool payload.
   * **Approve / Continue:** Executes the paused tool call and resumes the loop without restarting.
   * **Reject with Reason:** Injects `FunctionCallOutputItem` containing the human's override reason (e.g., *"Client agreed to split fee 50/50 — treat as SHA"*) straight back into `AuditorAgent`'s loop so it adapts and re-verifies!
   * **Stop / Abort Case:** Cancels execution cleanly at the breakpoint and records status `"ABORTED_BY_OPERATOR"` without mutating final settlement outputs.
   * **CLI / Headless Auto Mode (`--auto`):** Resolves cleanly according to configured policy so automated tests never hang.

---

## 4. Structured Output Contract (`AuditVerdict`)

```ts
export interface AuditVerdict {
  caseId: string
  invoiceId: string
  wireId: string
  status: "CLEAN" | "RECOVERABLE_FEE_VIOLATION" | "VARIANCE_DETECTED" | "DUPLICATE_WIRE"
  plainEnglishSummary: string
  numbers: {
    invoicedMinor: number
    invoicedCurrency: string
    midMarketEquivalentMinor: number
    settledMinor: number
    settledCurrency: string
    fxSpreadLossMinor: number
    fxSpreadBps: number
    liftingAndRepairFeesMinor: number
    platformFeeMinor: number
    recoverableFeeMinor: number
    unexplainedVarianceMinor: number
  }
  replay: {
    actualNetMinor: number
    optimalTransparentNetMinor: number
    totalLeakMinor: number
    totalLeakBps: number
  }
  sourceRefs: SourceRef[]
  disputeNotice?: string
  disclaimer: "Synthetic/public data demonstration only. Not financial or legal advice."
}
```
