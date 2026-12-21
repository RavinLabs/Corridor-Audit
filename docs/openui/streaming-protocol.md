# OpenUI Streaming API & Protocol (`POST /api/openui/stream`)

**Source:** [`src/app/api/openui/stream/route.ts`](../../src/app/api/openui/stream/route.ts)  
**Runtime:** Next.js App Router (`export const runtime = "nodejs"`, `dynamic = "force-dynamic"`)  
**Min Role:** `viewer` (via `authorizeCorridorRequest`)  
**Response Content-Type:** `application/x-ndjson; charset=utf-8`

---

## 1. Request Body

```json
{
  "prompt": "Audit this settlement case and show fee violations with evidence",
  "caseId": "CASE-2026-008",
  "mode": "case",
  "outputMode": "openui"
}
```

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `prompt` | `string` | No | Natural-language operator question. Defaults to `"Audit this corridor and show what needs my decision"`. |
| `caseId` | `string` | No | Explicit case ID. When omitted, auto-selection picks the highest-impact case for `mode`. |
| `mode` | `"case" \| "fx" \| "approvals" \| "compare"` | No | Detected from `prompt` keywords if omitted. |
| `outputMode` | `"openui" \| "chat"` | No | `"openui"` (default) streams OpenUI Lang. `"chat"` streams a plain-text conversational response from the same LLM. |

### Auto-Selection Strategy (when `caseId` is omitted)
- **`fx`:** Cross-currency case with the highest `spreadBps`.
- **`case`:** `OUR` clause fee violation case with the highest `leakageMinor`, falling back to highest-leakage flagged case.
- **`approvals`:** Flagged (`bad` / `warn`) case with the highest `leakageMinor`.
- **`compare`:** Sends top 6 cases sorted by estimated leakage.

---

## 2. NDJSON Response Stream Frames

Each line of the HTTP response is a standalone JSON object:

| `type` | Fields | When Emitted | Client Handling |
| :--- | :--- | :--- | :--- |
| `meta` | `source`, `mode`, `caseId`, `engine`, `provider` | First frame immediately after request setup | Updates `resolvedCaseId` badge |
| `thinking` | `text` | Connection message + every live reasoning delta from the LLM | Appends to collapsible **Reasoning trace** panel and auto-scrolls |
| `replace` | `text` | On each OpenUI Lang content delta (after stripping accidental markdown code fences) | Updates `openuiResponse` passed to `<Renderer isStreaming />` |
| `chat_delta` | `text` | On each plain-text delta when `outputMode === "chat"` | Appends to `rawText` rendered via `<MarkdownContent />` |
| `error` | `message` | Missing API key, HTTP failure, or empty LLM output | Displays explicit error banner (zero silent fallback) |
| `done` | none | Final frame when stream terminates | Ends streaming state and auto-collapses Reasoning trace if content arrived |

### Response Headers
- `Cache-Control: no-cache, no-transform`
- `X-OpenUI-Source`: `live-cases` or `demo-dataset`
- `X-OpenUI-Engine`: `live-llm`

---

## 3. Provider SSE Adapter Architecture

```mermaid
flowchart LR
    REQ["streamFromLiveLLM()"] --> SW{"config.provider"}
    SW -- "gemini" --> GEM["POST :streamGenerateContent?alt=sse\npart.thought -> thinking\npart.text -> content"]
    SW -- "anthropic" --> ANT["POST /v1/messages (stream: true)\ndelta.thinking -> thinking\ndelta.text -> content"]
    SW -- "openai / nvidia /\ngroq / openrouter / ollama" --> OAI["POST /chat/completions (stream: true)\ndelta.reasoning_content|reasoning -> thinking\ndelta.content|message.content -> content"]
    GEM & ANT & OAI --> FLUSH["Flush trailing SSE buffer\nReport finish_reason != stop"]
```

### Reliability Safeguards
1. **Markdown fence stripping:** `stripMarkdownFences()` removes accidental ```` ```openui ```` or ```` ``` ```` wrappers before passing code to `<Renderer />`.
2. **Trailing buffer flush:** After `reader.read()` returns `done: true`, any remaining non-empty `buf` line is parsed via `processLine(buf)`.
3. **`message.content` compatibility:** Handles OpenAI-compatible proxies that place final output inside `choice.message.content` instead of `choice.delta.content`.
4. **`finish_reason` visibility:** If `finish_reason` is reported and is not `"stop"` (for example, `"length"`), the stream emits `[Model stopped early: finish_reason=...]` inside the **Reasoning trace** box.
5. **Cancellation propagation:** Passes `request.signal` directly into `fetch()` so closing the tab or starting a new query cleanly aborts the upstream LLM stream.
