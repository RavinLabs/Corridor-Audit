# OpenUI Lang Component Library Reference

**Source:** [`src/lib/openui-corridor.tsx`](../../src/lib/openui-corridor.tsx)  
**Runtime:** `@openuidev/react-lang@1.3.1` with `zod/v4` validation schemas

The library is exported as `corridorOpenUILibrary` via `createLibrary({ root: "AuditStack", components: [...] })`. Every statement emitted by the LLM uses strict positional arguments matching the Zod object field order below.

---

## Component Hierarchy

```mermaid
flowchart TD
    ROOT["AuditStack\n(root layout)"] --> GRID["AuditGrid\n(1-4 columns)"]
    ROOT --> VERDICT["VerdictBanner\n(clickable review badge)"]
    ROOT --> FX["FxSpreadCard\n(rate comparison & bar)"]
    ROOT --> FEES["FeeAuditTable\n(interactive dispute flags)"]
    ROOT --> EVID["EvidenceList\n(clickable source citations)"]
    ROOT --> CHART["CorridorBarChart\n(ranked corridor leakage)"]
    ROOT --> GATE["SettlementGateCard\n(Approve / Reject / Hold)"]
    ROOT --> NOTE["CalloutNote\n(next steps & rationale)"]
    GRID --> METRIC["MetricTile\n(KPI summary card)"]
```

---

## Full Component Specifications

### 1. `AuditStack`
Vertical layout container stacking OpenUI child nodes.
```text
AuditStack(children: Component[], gap?: "sm" | "md" | "lg")
```
- **Default gap:** `"md"` (`space-y-4`)
- **Renders:** Nested components via `renderNode(child)`

### 2. `AuditGrid`
Responsive multi-column grid for KPI tiles or side-by-side cards.
```text
AuditGrid(children: Component[], columns?: number)
```
- `columns <= 2` -> `grid-cols-1 md:grid-cols-2`
- `columns === 3` (default) -> `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`
- `columns >= 4` -> `grid-cols-1 sm:grid-cols-2 xl:grid-cols-4`

### 3. `VerdictBanner`
Headline reconciliation banner showing case ID, corridor, verdict status, summary, and leakage KPI.
```text
VerdictBanner(
  caseId: string,
  title: string,
  corridor: string,
  verdict: string,
  tone: "ok" | "warn" | "bad",
  impact: string,
  summary: string
)
```
- **Interactive actions:** Clicking either the `caseId` pill or the verdict badge (for example, `REVIEW REQUIRED`) triggers `open_review` with `{ caseId, verdict }`, opening CorridorAudit's `CaseInspectorModal` on the `ledger` / `technical` tab.
- **Disabled during streaming:** Buttons remain disabled while `useIsStreaming()` is `true`.

### 4. `MetricTile`
Compact KPI card for headline amounts, rates, or exception counts.
```text
MetricTile(label: string, value: string, subtitle: string, tone?: "ok" | "warn" | "bad" | "neutral")
```

### 5. `FxSpreadCard`
Visual FX benchmark comparison card showing mid-market reference rate, applied bank rate, spread in basis points, hidden dollar impact, and a threshold bar (`50 bps` marker).
```text
FxSpreadCard(
  pair: string,
  midMarketRate: string,
  appliedRate: string,
  spreadBps: number,
  dollarImpact: string,
  source: string,
  note: string
)
```
- **Zero-spread rule:** When `spreadBps <= 0`, `fillPct` renders `0%` width cleanly.
- **Severity mapping:** `>= 80 bps` (`bad`), `>= 35 bps` (`warn`), `< 35 bps` (`ok`).

### 6. `FeeAuditTable`
Interactive fee reconciliation table displaying expected vs. charged amounts with per-row dispute flagging.
```text
FeeAuditTable(
  title: string,
  caseId: string,
  rows: Array<{
    item: string,
    expected: string,
    charged: string,
    status: string,
    note: string
  }>
)
```
- **Interactive actions:** Clicking **`Flag`** / **`Flagged`** toggles row highlight and fires `flag_fee` with `{ caseId, item, flagged, charged, expected }`.

### 7. `EvidenceList`
Source-linked audit citations from invoices, SWIFT MT103 messages, ISO 20022 `camt.053` XML, or platform CSVs.
```text
EvidenceList(
  title: string,
  items: Array<{
    sourceType: string,
    recordId: string,
    field: string,
    excerpt: string
  }>
)
```
- **Interactive actions:** Every citation card is a full-width button displaying `Open source ->`. Clicking dispatches `open_evidence` with `{ sourceType, recordId, field, excerpt }`, opening CorridorAudit's `CaseInspectorModal` preview inspector (or navigating to the **Raw Data Vault** when the case is not yet loaded in the live inspector map).

### 8. `CorridorBarChart`
Horizontal comparison bar chart ranking estimated leakage or spread across corridors or cases.
```text
CorridorBarChart(
  title: string,
  subtitle: string,
  bars: Array<{
    label: string,
    value: number,
    displayValue: string,
    tone: string
  }>
)
```

### 9. `SettlementGateCard`
Human-in-the-loop settlement approval gate with optional audit note input and three decision actions.
```text
SettlementGateCard(
  caseId: string,
  prompt: string,
  recommendedAction: string,
  amountAtRisk: string
)
```
- **Interactive actions:**
  - **`Approve Settlement`** -> `resolve_breakpoint` (`decision: "approve"`)
  - **`Reject & Open Dispute`** -> `resolve_breakpoint` (`decision: "reject"`)
  - **`Hold for Review`** -> `resolve_breakpoint` (`decision: "stop"`)
- Persists to `POST /api/breakpoints/[caseId]/resolve` when a pending durable breakpoint exists on the case. Otherwise logs cleanly in the OpenUI session action log with no `404` console error.

### 10. `CalloutNote`
Concise rationale, policy warning, or next-step recommendation box.
```text
CalloutNote(title: string, body: string, tone?: "ok" | "warn" | "bad" | "neutral")
```

---

## `onAction` Event Contract Summary

| `event.type` | Source Component | Payload (`event.params`) | Host Behavior in `OpenUILiveView` |
| :--- | :--- | :--- | :--- |
| `open_review` | `VerdictBanner` | `{ caseId, verdict }` | Opens `CaseInspectorModal` (`ledger` / `technical` tab) |
| `open_evidence` | `EvidenceList` | `{ sourceType, recordId, field, excerpt }` | Opens `CaseInspectorModal` (`preview` tab) or **Raw Data Vault** |
| `flag_fee` | `FeeAuditTable` | `{ caseId, item, flagged, charged, expected }` | Updates disputed counter badge and appends to Action Log |
| `resolve_breakpoint` | `SettlementGateCard` | `{ caseId, decision, reason }` | Calls `POST /api/breakpoints/[caseId]/resolve` if breakpoint pending; logs result |

---

## Theming & Accessibility

- All components use **rounded-square (`rounded-lg` / `rounded-xl`)** badges and cards matching CorridorAudit's workbench design language.
- Complete light-mode parity is defined in [`src/app/globals.css`](../../src/app/globals.css) under `html[data-theme="light"]`.
- Every component spreads `bindSource?.()` on its root element to preserve OpenUI provenance inspection.
