# 02 — Data Schemas, Banking Standards & Deterministic Math

---

## 1. Golden Rule: Integer Minor Units Only (Zero Floating-Point Bugs)

Financial math **never** runs inside LLM text generation and **never** uses raw JavaScript floats like `10000.12 - 9955.07`.
All monetary values are stored and calculated in **integer minor units (cents)** (`amountMinor: number`, plus `currency: string`, e.g., `USD`, `EUR`, `GBP`, `RSD`, `JPY` with `minorDigits = 2` or `0` for `JPY`).

```ts
export type CurrencyCode = string // ISO 4217 uppercase, e.g. "EUR", "USD", "GBP"

export interface Money {
  amountMinor: number // integer cents (e.g. $100.50 -> 10050)
  currency: CurrencyCode
}

export interface SourceRef {
  sourceType: "invoice" | "mt103" | "camt053" | "bank_csv" | "platform_csv" | "pdf_extract" | "ecb_fx"
  recordId: string    // e.g. "INV-2041", "WIRE-908"
  field: string       // e.g. ":71G:", "amount", "rates.USD"
  rawExcerpt: string  // exact raw line/value from input
}

export const MINOR_UNIT_EXPONENTS: Record<string, number> = {
  JPY: 0, KRW: 0, VND: 0,
  BHD: 3, KWD: 3, OMR: 3, JOD: 3, TND: 3,
  // All standard currencies (USD, EUR, GBP, RSD, CHF, CAD, AUD, INR, etc.) = 2
}
```

Every output number shown in the UI or dispute memo **must attach a `SourceRef[]`**. If `SourceRef[]` is empty, `AuditorAgent` blocks the figure.

---

## 1B. All Supported Input Formats (Implemented Channels)

| Format | Real-World Examples | Deterministic Parser |
|---|---|---|
| **`.csv`** | Bank statements (Wise/Revolut/Mercury), Upwork, Stripe, PayPal, QuickBooks/Xero exports | `csv-parser.ts` (auto-detects columns + normalizes decimals to integer minor units) |
| **`.json`** | Webhook payloads (`POST /api/webhooks/inbound`), JSON API exports, JSON settlement-case schema (`parseJsonSettlementCases`) | Zod schema validation (`src/core/ingest/case-schema.ts`) |
| **`.txt`** | SWIFT MT103 / MT940 wire advices (`:20:`, `:32A:`, `:33B:`, `:36:`, `:70:`, `:71A/F/G:`) | `mt103-parser.ts` |
| **`.xml`** | ISO 20022 `camt.053` bank statements | `camt053-parser.ts` |
| **`.pdf`** | Client PDF invoices & bank wire advice PDFs (text-based) | Pure-JS text extractor (`src/core/parsers/pdf-parser.ts`) -> structured extraction + `SourceRef` |
| **`.png` / `.jpg` / …** | Scanned receipt screenshots (hybrid Vision + `tesseract.js` OCR) | `ocr-extractor.ts` (extracts text via OCR when no text layer exists) |
| **Raw Paste** | Copy-pasted email body, messy wire alert, or single quick invoice summary | Pre-parsed + normalized via tools |
| **Email adapter JSON** | Email attachments pushed through `POST /api/webhooks/email` | `src/core/integrations/email-parser.ts` |

Ingestion caps (see [`src/core/ingest/limits.ts`](../../src/core/ingest/limits.ts)): **500 cases max per ingestion** (`MAX_CASES_PER_INGESTION`) and **100 candidate wires max per case** (`MAX_CANDIDATE_WIRES_PER_CASE`).

---

## 2. Core Input Schemas (Synthetic / Public Data Only)

### 2.1 Invoice Record (`InvoiceInput`)
```ts
export type ChargeBearerClause = "OUR" | "SHA" | "BEN"

export interface InvoiceInput {
  invoiceId: string              // e.g. "INV-2026-101"
  vendorOrClient: string         // synthetic entity name (e.g. "Nordic Gear GmbH")
  issueDate: string              // YYYY-MM-DD
  dueDate: string                // YYYY-MM-DD
  expectedAmount: Money          // e.g. { amountMinor: 1000000, currency: "EUR" }
  expectedSettlementCurrency: CurrencyCode // currency receiver expects in bank
  contractedChargeBearer: ChargeBearerClause // e.g. "OUR" (sender pays all wire fees)
  withholdingTaxRateBps: number  // basis points, e.g. 0 or 500 (= 5.00%)
  remittanceHint?: string        // PO number or customer reference
}
```

### 2.2 SWIFT MT103 Parsed Record (`ParsedMt103`)
Supports standard SWIFT MT103 text blocks containing real bank-to-bank tags:

| Tag | Meaning | Parsed Fields |
|---|---|---|
| `:20:` | Transaction Reference | `transactionRef` |
| `:32A:` | Value Date, Settled Currency & Settled Amount | `valueDate` (`YYMMDD` -> `YYYY-MM-DD`), `settledAmount: Money` |
| `:33B:` | Original Currency & Instructed Amount (before bank FX) | `instructedAmount: Money` |
| `:36:` | Exchange Rate applied by bank (optional) | `bankAppliedRate?: number` |
| `:50K:` / `:50F:` | Ordering Customer (Sender) | `orderingCustomer` |
| `:59:` | Beneficiary Customer | `beneficiary` |
| `:70:` | Remittance Information (invoice ref — may be missing/truncated!) | `remittanceInfo?: string` |
| `:71A:` | Details of Charges (`OUR`, `SHA`, `BEN`) | `chargeBearer` |
| `:71F:` | Sender's Charges (repeatable) | `senderCharges: Money[]` |
| `:71G:` | Receiver's / Intermediary Deducted Charges | `receiverCharges: Money[]` |

```ts
export interface WireOrBankInput {
  wireId: string
  format: "mt103" | "bank_csv" | "camt053" | "platform_payout"
  platformName?: "upwork" | "stripe" | "wise" | "paypal" | "payoneer" | "direct_bank"
  rawText?: string
  valueDate: string              // YYYY-MM-DD
  instructedAmount?: Money       // from :33B: or gross platform payout before FX
  settledAmount: Money           // net cash that actually hit receiver bank (:32A: or bank CSV)
  bankAppliedRate?: number       // from :36: or derived settled / instructed
  chargeBearer?: ChargeBearerClause // from :71A:
  platformFee?: Money            // explicit platform withdrawal/service fee (Upwork/Stripe/PayPal)
  senderCharges: Money[]         // :71F:
  receiverCharges: Money[]       // :71G: / intermediary lifting fee / repair fee
  repairFee?: Money              // explicit ISO 20022 repair deduction if present
  remittanceInfo?: string        // from :70: or bank memo (may be empty -> orphan wire!)
  senderName?: string
}
```

### 2.3 Public ECB FX Benchmark (`FxRateRecord`)
Fetched live with **zero API key** from Frankfurter (`https://api.frankfurter.app/{date}?from={base}&to={quote}`), falling back automatically to `data/fallback-rates.json` if offline or on a weekend/holiday (Frankfurter handles non-business days automatically by returning the latest prior ECB TARGET rate, and we store the exact returned `date` in `SourceRef`).

```ts
export interface FxRateRecord {
  from: CurrencyCode
  to: CurrencyCode
  requestedDate: string  // YYYY-MM-DD
  ecbRateDate: string    // actual ECB date returned by Frankfurter
  midMarketRate: number  // e.g. 1.0963
  source: "frankfurter_live" | "bundled_ecb_cache"
  sourceUrl: string      // e.g. "https://api.frankfurter.app/2026-11-24?from=EUR&to=USD"
}
```

---

## 3. Exact Reconciliation & Forensics Formulas

All formulas below live in deterministic TypeScript functions inside `src/core/money.ts` and `src/runtime/tools/`:

### Formula A — Mid-Market Equivalent, Currency Normalization & Bank FX Spread Loss
**Currency Normalization Rule:** All numbers in a case are normalized into `settledCurrency` (the currency that actually landed in the receiver's bank) before subtraction—never subtract EUR minor units from USD minor units directly! If any fee (`receiverCharges` or `repairFee` or `senderCharges`) is expressed in `instructedCurrency`, convert it to `settledCurrency` using the official ECB `midMarketRate` (`Math.round(feeMinor * midMarketRate)`), and record both the original currency and converted minor units in `SourceRef`.

When `instructedCurrency !== settledCurrency`:
1. `midMarketExpectedMinor = Math.round(instructedGrossMinor * midMarketRate)` *(adjusted for minor-unit scale difference if e.g. JPY)*
2. `impliedGrossBeforeReceiverFeesMinor = settledAmountMinor + normalizedReceiverChargesMinor + normalizedRepairFeeMinor`
   *(Note: if bank converted `:33B:` at `:36:`, check `:33B: * :36:` vs `:32A:` + `:71G:` to separate pure FX markup from lifting fees!)*
3. `fxSpreadLossMinor = midMarketExpectedMinor - impliedGrossBeforeReceiverFeesMinor`
4. `fxSpreadBps = Math.round((fxSpreadLossMinor / midMarketExpectedMinor) * 10000)` *(basis points markup, e.g., `345 bps = 3.45%`)*

### Formula B — Recoverable Fee Violation Check (`:71A:OUR` vs `:71G:`)
- If `invoice.contractedChargeBearer === "OUR"` **or** `wire.chargeBearer === "OUR"`:
  - Any `receiverCharges` (`:71G:`) or unagreed lifting/repair fee deducted from the beneficiary is a **Contract/SWIFT `OUR` Violation**:
  - `recoverableFeeMinor = sum(receiverChargesMinor) + (repairFeeMinor ?? 0)`
- If `chargeBearer === "SHA"` or `"BEN"`:
  - Lifting fees are classified as `expectedCorridorFeeMinor` (unless exceeding corridor benchmark threshold, flagged as advisory only).

### Formula C — Cent-Proof Reconciliation Identity
Every reconciled case must satisfy:
$$\text{ExpectedEquivalentMinor} - \text{FxSpreadLossMinor} - \text{DeductedFeesMinor} - \text{WithholdingTaxMinor} - \text{NetSettledMinor} = \text{UnexplainedVarianceMinor}$$

- **Verified Closed (`PASS`):** `UnexplainedVarianceMinor === 0` AND all `SourceRef[]` present.
- **Discrepancy Flagged (`VARIANCE_ALERT`):** `UnexplainedVarianceMinor !== 0` (e.g., an unexplained `$52.00` short-pay or stripped fee not declared in `:71G:`).

---

## 4. Synthetic Demonstration Data

The repository does not bundle a scenario JSON batch; synthetic demonstration data is produced through the ingestion channels (JSON settlement cases, CSV uploads, webhook payloads) and the automated test fixtures. Public ECB reference rates are available from Frankfurter (api.frankfurter.app) with automatic fallback to the bundled offline cache data/fallback-rates.json.

All cases, verdicts, raw records, integrations, and OpenUI conversations/messages/checkpoints persist in the local SQLite database (data/corridoraudit.db, 25 tables, WAL mode) — see [docs/developer/database-schema.md](../developer/database-schema.md).

Encrypted columns (*_encrypted flags) protect sensitive source material with AES-256-GCM via the vault (src/core/security/vault.ts); the audit trail is hash-chained (SHA-256) in workspace_audit_log.
