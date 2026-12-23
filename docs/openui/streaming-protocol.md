# OpenUI Streaming API & Protocol (`POST /api/openui/stream`)

**Source:** [`src/app/api/openui/stream/route.ts`](../../src/app/api/openui/stream/route.ts)
**Runtime:** Next.js App Router (`export const runtime = "nodejs"`, `dynamic = "force-dynamic"`)
**Min Role:** `viewer` (via `authorizeCorridorRequest`; not `workspaceScoped`)
**Response Content-Type:** `application/x-ndjson; charset=utf-8`

This endpoint returns OpenUI Lang programs for the single Live UI renderer. Its generated library spec currently contains **106 components in 12 groups** (86 unique upstream general/chat components plus 20 app-specific components); the word “chat” here describes one upstream component library, not a plain-text response mode. See [component-library.md](component-library.md) for the full inventory and limits.

> For full endpoint contracts including conversations, checkpoints, and fee flags, see [05-developer-api-reference.md](05-developer-api-reference.md).

---

## 1. Request Body

```json
{
  "prompt": "Audit this settlement case and show fee violations with evidence",
  "caseId": "CASE-2026-008",
  "conversationId": "b2f1e0c4-9c4d-4df2-9a6e-1e0c6cf88f10",
  "mode": "case",
  "appContext": {
    "openuiActionLog": [],
    "terminalEvents": [],
    "queueCaseIds": [],
    "selectedCaseAgentStreams": {}
  }
}
```

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `prompt` | `string` | Yes | Natural-language operator question. Empty returns `400 { "error": "Enter a question or instruction for OpenUI." }`. |
| `caseId` | `string` | No | Explicit case ID. When omitted, smart auto-selection picks the highest-impact case for `mode`. |
| `conversationId` | `string` | No | Workspace-validated thread ID; loads up to 12 prior messages as LLM memory and appends the user prompt immediately. |
| `mode` | `"case" \| "fx" \| "approvals" \| "compare"` | No | Case-context category; it selects relevant loaded data and does not change the renderer. Detected from `prompt` keywords if omitted. |
| `appContext` | `object` | No | Optional `openuiActionLog`, `terminalEvents`, `queueCaseIds`, `selectedCaseAgentStreams` merged into `contextPayload` (log arrays sliced to last 20). |

### Auto-Selection Strategy (when `caseId` is omitted)
- **`fx`:** Cross-currency case with the highest `spreadBps`.
- **`case`:** `OUR` clause fee violation case with the highest `leakageMinor`, falling back to highest-leakage flagged case.
- **`approvals`:** Flagged (`bad` / `warn`) case with the highest `leakageMinor`.
- **`compare`:** Sends top 6 cases sorted by estimated leakage.

### Mode Keyword Precedence
Explicit `mode` wins. Otherwise `detectMode` checks in order: `compare` (`/(compar|all corridor|overview|summary|ranking|worst|most leakage)/`), `fx` (`/(fx|spread|rate|interbank|ecb|markup|bps|currency)/`), `approvals` (`/(approv|pending|gate|breakpoint|hold|need my|review|escalat)/`), default `case`.

---

## 2. NDJSON Response Stream Frames

Each line of the HTTP response is a standalone JSON object (`JSON.stringify(obj) + "\n"`), **not** SSE `data:` prefixed.

| `type` | Fields | When Emitted | Client Handling |
| :--- | :--- | :--- | :--- |
| `meta` | `source`, `mode`, `caseId`, `engine: "live-llm"`, `provider`, `checkpointId?`, `conversationId?` | First frame after setup | Sets `resolvedCaseId`, stores `checkpointIdRef`, refines auto-title from server-resolved `caseId` |
| `thinking` | `text` | Connection banner + every live reasoning delta + early-stop/repair notices | Appends to collapsible **Reasoning trace** panel and auto-scrolls to `thinkingEndRef` |
| `replace` | `text` | On each OpenUI Lang content delta (after `stripMarkdownFences`), final `finalClean`, or `""` on invalid final output | Replaces `openuiResponse` passed to `<Renderer isStreaming />` |
| `error` | `message` | Missing API key, empty LLM response, provider/stream failure, invalid OpenUI Lang after repair | Displays explicit error banner; zero silent fallback |
| `done` | none | Final frame before `controller.close()` | Ends streaming state; auto-collapses reasoning trace if content arrived |

> **Legacy compatibility:** the client also accepts `{ "type": "delta", "text": "..." }` (appended to `acc`), but the current server never emits it.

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
    FLUSH --> VAL["stripMarkdownFences +\ncreateStreamingParser(spec.schema, spec.root)"]
    VAL -->|"invalid / incomplete"| REP["One repair pass\n≤20 formatted errors · temp 0.4"]
    REP --> VAL
    VAL -->|"valid"| PERSIST["Delete checkpoint · append assistant message · done"]
```

| Provider Family | Endpoint | Thinking Field | Token Cap Policy |
| :--- | :--- | :--- | :--- |
| NVIDIA NIM | OpenAI-compatible `/chat/completions` | `delta.reasoning_content` / `delta.reasoning` | Uncapped |
| OpenAI | OpenAI-compatible (`max_completion_tokens`) | `delta.reasoning_content` / `delta.reasoning` | Uncapped |
| Groq | OpenAI-compatible | `delta.reasoning_content` / `delta.reasoning` | Uncapped |
| OpenRouter | OpenAI-compatible | `delta.reasoning_content` / `delta.reasoning` | Uncapped |
| Ollama (local) | OpenAI-compatible, no key required | `delta.reasoning_content` / `delta.reasoning` | Uncapped |
| Google Gemini | `streamGenerateContent?alt=sse` | `part.thought === true` | Uncapped |
| Anthropic | `/v1/messages` (`stream: true`) | `content_block_delta` (`delta.thinking`) | `16000` (API requires field) |

### Temperature Policy
Default `0.4`. OpenUI generation uses `0.4` for factual case requests (`/audit|reconcil|verdict|dispute|settlement|corridor|selected case|this case|\bfee\b|\bfx\b|leakage|evidence|approval|breakpoint/i`) and `0.7` otherwise. The single repair pass uses `0.4`.

### System Prompt & Tools
`OPENUI_SYSTEM_PROMPT` is generated with `generateSystemPrompt({ ...OPENUI_LIBRARY_SPEC, preamble, bindings: true, builtinFunctions: true, toolCalls: true, tools, additionalRules })` from `@openuidev/lang-core`. Declared tools: `get_selected_case`, `list_cases`, `query_cases` (max 50), `get_case_trace`, `flag_fee`, `resolve_breakpoint`.

### Repair Contract
If `root =` is missing, `validateOpenUIProgram` reports errors, or the parser reports `incomplete`, the server performs **exactly one** regeneration pass passing up to 20 formatted `[code] component+path (statement: ...): message` errors plus the previous response clipped to 6000 chars. The repair is accepted only if the error count does not increase and incompleteness does not worsen. Structured log line: `[openui] provider=... mode=... case=... firstErrors=... finalErrors=... incomplete=... repaired=... chars=...`.

---

## 4. Context Assembly & Truncation Limits

| Context Element | Source / Limit |
| :--- | :--- |
| Case catalog | `initCorridorOrchestrator().state.casesById` or `dataset/corridor-audit-demo-cases.json` |
| `selectedCase.sourceFields` | `rawText: undefined`; `rawExcerpt` clipped to 220 chars |
| `selectedCase.trace` | `listCaseTrajectoryEvents(selectedId, DEFAULT_WORKSPACE_ID, 0, 30)` |
| `conversationHistory` | `listOpenUIMessages(conversationId, workspaceId, 24).slice(-12)`; assistant content clipped to 2500, user to 1000 |
| `checkpoint` | `resumeCheckpoint.partialContent.slice(0, 6000)` + `checkpointNote` |
| `openuiActionLog`, `terminalEvents` | Last 20 entries each |
| Context JSON | Clipped to 9000 chars |
| Aggregates | `totalCases`, `byTone`, `leakageByCurrency`, `topLeakageCases` (top 5) |

All DB operations in the stream path are guarded so persistence issues cannot break generation.

---

## 5. Checkpoint Lifecycle (added `81f2a63`)

| Moment | Action |
| :--- | :--- |
| Run start | Load latest prior checkpoint; create `status = "running"`, `partialContent = ""`; emit `checkpointId` in `meta` |
| During stream | `maybeSaveCheckpoint` throttled to every `2000 ms` with status `"running"` |
| Error / interruption | Save with status `"interrupted"` or `"error"`; retained for Continue |
| Successful `done` | Delete active and resumed checkpoints; append the current assistant OpenUI Lang program with `viewMode: "ui"` and `caseId` (older persisted raw/chat turns remain readable as legacy history) |
| Client Stop | `POST /api/openui/conversations/{id}/checkpoint` with `status: "interrupted"` and current partial content |
| Client Continue | `runStream("Continue exactly where you left off. ...")` with saved `checkpoint.partialContent` injected into context |

---

## 6. Reliability Safeguards

1. **Markdown fence stripping:** `stripMarkdownFences()` removes accidental ```` ```openui ```` / ```` ```openui-lang ```` / ```` ``` ```` wrappers before streaming to `<Renderer />`.
2. **Trailing SSE buffer flush:** After `reader.read()` returns `done: true`, any remaining non-empty `buf` line is parsed via `processLine(buf)`.
3. **`message.content` compatibility:** Handles OpenAI-compatible proxies that place final output in `choice.message.content` instead of `choice.delta.content`.
4. **`finish_reason` visibility:** When `finish_reason !== "stop"` (e.g. `"length"`), emits `[Model stopped early: finish_reason=...]` in the Reasoning trace.
5. **Cancellation propagation:** `AbortController` → `fetch({ signal })` → `request.signal` cleanly aborts upstream LLM streaming.
6. **Non-fatal validation warnings:** Partial enum tokens during streaming (e.g. `"l"` for `align`) log via `console.warn("[OpenUI validation warning]", errors)` instead of showing a blocking error banner while `isStreaming`.
7. **SSR-safe hydration:** `sessionStorage` state is restored only in a mount `useEffect` guarded by `hydratedRef`, avoiding React `#418`.
