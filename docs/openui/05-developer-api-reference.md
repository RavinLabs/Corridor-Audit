# OpenUI API Reference

**Source:** [`src/app/api/openui/`](../../src/app/api/openui) · [`src/core/security/authorization.ts`](../../src/core/security/authorization.ts) · [`src/core/db/database.ts`](../../src/core/db/database.ts)
**Runtime:** Next.js App Router Route Handlers (`export const runtime = "nodejs"`, `export const dynamic = "force-dynamic"`)
**Version:** Current API contract; component-library snapshot updated 2026-12-23

---

## 1. Endpoint Index

All five OpenUI route files share the same authorization model: `authorizeCorridorRequest(request, minimumRole, { workspaceScoped })` from `src/core/security/authorization.ts`, with the active workspace read via `authorizedRequestWorkspaceId(request)`.

| Endpoint | Method | Minimum Role | Workspace Scoped | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `/api/openui/stream` | `POST` | `viewer` | No | Stream a live LLM-generated OpenUI Lang program (NDJSON) |
| `/api/openui/conversations` | `GET` | `viewer` | Yes | List conversations for the workspace (including archived), newest updated first |
| `/api/openui/conversations` | `POST` | `viewer` | Yes | Create a conversation (default title `"New chat"`) |
| `/api/openui/conversations/[id]` | `GET` | `viewer` | Yes | Fetch conversation, up to 500 messages, and its latest usable checkpoint |
| `/api/openui/conversations/[id]` | `PATCH` | `viewer` | Yes | Rename (`title`) and/or archive/restore (`archived`) a conversation |
| `/api/openui/conversations/[id]` | `DELETE` | `controller` | Yes | Permanently delete conversation, messages, and checkpoints |
| `/api/openui/conversations/[id]/checkpoint` | `POST` | `viewer` | Yes | Create or update a partial-stream checkpoint for resume |
| `/api/openui/fee-flags` | `GET` | `viewer` | Yes | Derive current fee-flag map from the workspace audit log |
| `/api/openui/fee-flags` | `POST` | `controller` | Yes | Append an `openui.fee_flag` audit event (set or clear a flag) |

Role ranks (`authorization.ts:78`): `viewer = 0`, `analyst = 1`, `controller = 2`, `owner = 3`. When local loopback authentication is disabled, the workspace resolves to `DEFAULT_WORKSPACE_ID = "ws-default"`.

> **Operational caveat:** `/api/openui/stream` is deliberately not `workspaceScoped` (it reads the shared live orchestrator state). When Cognito auth is enabled and a non-default workspace calls it, the authorization helper returns HTTP `503`. Mutations are additionally protected by CSRF `Origin` / `sec-fetch-site` checks and per-`(workspaceId, sub, bucketClass)` rate limits: read `120/min`, mutation `30/min`, upload `10/min`, `provider_sync` `6/min`.

---

## 2. `POST /api/openui/stream`

**Source:** [`src/app/api/openui/stream/route.ts`](../../src/app/api/openui/stream/route.ts)

Generates an OpenUI Lang program from the configured live LLM provider. The response is rendered through the single Live UI surface; there is no plain Markdown chat output path or fallback template. Failures are reported as an `error` frame.

### 2.1 Request Body

```json
{
  "prompt": "Audit the selected case: explain the verdict and fee findings.",
  "caseId": "CASE-2026-001",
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

| Field | Type | Required | Behavior |
| :--- | :--- | :--- | :--- |
| `prompt` | `string` | Yes | Empty or whitespace-only returns `400 { "error": "Enter a question or instruction for OpenUI." }` |
| `caseId` | `string` | No | Explicit case selection; falls back to smart selection from the prompt / active case |
| `conversationId` | `string` | No | Validates workspace ownership; loads up to 12 prior messages for LLM memory and appends the new user message |
| `mode` | `"case" \| "fx" \| "approvals" \| "compare"` | No | Optional case-context category used to select relevant loaded data; it does not switch the user to a different response renderer. Otherwise inferred from the prompt (see §2.2). |
| `appContext` | `object` | No | Optional `openuiActionLog`, `terminalEvents`, `queueCaseIds`, `selectedCaseAgentStreams` appended to the model context |

### 2.2 Mode Detection

`detectMode(prompt, explicitMode)` evaluates in this order when `mode` is omitted:

| Priority | Mode | Trigger Regex |
| :--- | :--- | :--- |
| 1 | `compare` | `/(compar\|all corridor\|overview\|summary\|ranking\|worst\|most leakage)/` |
| 2 | `fx` | `/(fx\|spread\|rate\|interbank\|ecb\|markup\|bps\|currency)/` |
| 3 | `approvals` | `/(approv\|pending\|gate\|breakpoint\|hold\|need my\|review\|escalat)/` |
| 4 | `case` | Default fallback |

### 2.3 Response Frames (NDJSON)

`Content-Type: application/x-ndjson; charset=utf-8`, `Cache-Control: no-cache, no-transform`, `X-OpenUI-Source: <live-cases|demo-dataset>`, `X-OpenUI-Engine: live-llm`. Each line is `JSON.stringify(obj) + "\n"` (not SSE `data:` prefixed).

| `type` | Payload | When Emitted | Client Handling |
| :--- | :--- | :--- | :--- |
| `meta` | `source`, `mode`, `caseId`, `engine: "live-llm"`, `provider`, `checkpointId?`, `conversationId?` | First frame, always | Stores checkpoint/conversation IDs, resolves `caseId`, applies provider label |
| `thinking` | `text: string` | Connection banner, provider reasoning deltas, early-stop notice, repair notice | Appends to the reasoning trace panel |
| `replace` | `text: string` | Full cleaned program on each delta (`stripMarkdownFences(streamedSoFar)`), final `finalClean`, or `""` on invalid final output | Replaces the OpenUI Lang document in the renderer |
| `error` | `message: string` | No LLM configured, empty LLM response, provider/stream failure, invalid OpenUI Lang after repair | Displays the error banner and saves an interrupted checkpoint |
| `done` | — | Last frame before `controller.close()` | Finalizes UI, clears active streaming state |

> **Legacy note:** the client also accepts `{ "type": "delta", "text": "..." }`, but the current server never emits it; `replace` is the authoritative program frame.

### 2.4 Context Assembly and Limits

`contextPayload` is assembled from the live orchestrator (`initCorridorOrchestrator().state.casesById`) with a fallback to `dataset/corridor-audit-demo-cases.json` (`source = "demo-dataset"`). It contains:

| Key | Contents |
| :--- | :--- |
| `userRequest`, `selectedCaseId`, `selectedCase` | Selected case's `sourceFields` (`rawText: undefined`, `rawExcerpt` clipped to 220 chars), `computedAnalysis`, `completedAgents` (`terms`, `fx`, `wire`, `anomaly`, `auditorVerdict`), expected/completed/failed agent roles, last 30 `trace` events, `queueState`, `pendingApproval` |
| `otherLoadedCases`, `aggregates` | `totalCases`, `byTone`, `leakageByCurrency`, `topLeakageCases` (top 5) |
| `conversationHistory` | Last 12 messages (`listOpenUIMessages(..., 24).slice(-12)`); assistant content clipped to 2500 chars, user to 1000; the current prompt is appended immediately |
| `checkpoint` | Prior `partialContent` clipped to 6000 chars plus a continuation instruction |
| `queueSummary`, `pendingApprovals`, `openuiActionLog`, `terminalEvents`, `queueCaseIds`, `selectedCaseAgentStreams` | Runtime state; action log and terminal events each limited to the last 20 entries; chat context JSON clipped to 9000 chars |

All database operations in the stream path are guarded so persistence issues cannot break generation.

### 2.5 Provider Adapters and Repair

`streamFromLiveLLM` supports three provider families with distinct SSE parsing:

```mermaid
flowchart LR
    P["Live LLM Config"] --> G["gemini<br/>streamGenerateContent?alt=sse"]
    P --> A["anthropic<br/>/v1/messages · content_block_delta"]
    P --> O["OpenAI-compatible<br/>openai · nvidia · groq<br/>openrouter · ollama"]
    G --> N["NDJSON Emitter<br/>thinking · replace"]
    A --> N
    O --> N
    N --> V["createStreamingParser<br/>spec.schema + spec.root"]
    V -->|"invalid or incomplete"| R["One repair pass<br/>≤20 formatted errors"]
    R --> V
    V -->|"valid"| D["done + assistant message persist"]
```

- **Temperature split:** default `0.4`; OpenUI generation uses `0.4` for factual case requests (`/audit|reconcil|verdict|dispute|settlement|corridor|selected case|this case|\bfee\b|\bfx\b|leakage|evidence|approval|breakpoint/i`) and `0.7` otherwise; the repair pass uses `0.4`.
- **Repair contract:** if `root =` is absent, `validateOpenUIProgram` reports errors, or the program is incomplete, the server performs **exactly one** regeneration pass including up to 20 formatted `[code] component+path (statement: ...): message` errors and the previous response clipped to 6000 chars. Repair is accepted only if the error count does not increase and incompleteness does not worsen. Structured log line: `[openui] provider=... mode=... case=... firstErrors=... finalErrors=... incomplete=... repaired=... chars=...`.
- **Declared tools:** `get_selected_case`, `list_cases`, `query_cases` (max 50), `get_case_trace`, `flag_fee`, `resolve_breakpoint`. The system prompt is generated with `generateSystemPrompt({ ...OPENUI_LIBRARY_SPEC, preamble, bindings: true, builtinFunctions: true, toolCalls: true, tools, additionalRules })` from `@openuidev/lang-core`.
- **Single-shot length:** no self-imposed `max_tokens` cap or artificial timeout; the prompt instructs the model to return one complete, proportionate response without filler.

### 2.6 Checkpoint Lifecycle in the Stream

| Moment | Action |
| :--- | :--- |
| Run start | Delete prior active checkpoint for the conversation if any; create `status = "running"`, `partialContent = ""`; emit `checkpointId` in `meta` |
| During stream | `maybeSaveCheckpoint` throttled to every `2000 ms` with `status = "running"` |
| Error / cancellation | Save with `status = "interrupted"` or `"error"`; retained for "Continue" |
| Successful `done` | Delete both active and resumed checkpoints; current server appends the assistant OpenUI Lang program with `viewMode: "ui"` and `caseId` (older persisted raw/chat turns remain readable as legacy history) |

---

## 3. Conversations CRUD

### 3.1 `GET /api/openui/conversations`

Returns `{ conversations: OpenUIConversationRecord[] }` from `listOpenUIConversations(workspaceId)`, ordered by `updated_at DESC, rowid DESC`, **including archived rows** so the client can render the `Archived` section.

```json
{
  "conversations": [
    {
      "id": "b2f1e0c4-9c4d-4df2-9a6e-1e0c6cf88f10",
      "title": "CASE-2026-001 · EUR → USD · Fee violation",
      "archived": false,
      "archivedAt": null,
      "createdAt": "2026-12-22T12:00:00.000Z",
      "updatedAt": "2026-12-22T12:04:12.000Z",
      "messageCount": 4
    }
  ]
}
```

### 3.2 `POST /api/openui/conversations`

Body: `{ "title": "Optional title" }` — trimmed and sliced to 120 characters; omitted title defaults to `"New chat"`. Returns `{ "conversation": OpenUIConversationRecord }` with `archived: false`, `archivedAt: null`, `messageCount: 0`.

### 3.3 `GET /api/openui/conversations/[id]`

Returns `{ conversation, messages, checkpoint }`:

- `messages`: `listOpenUIMessages(id, workspaceId, 500)` ordered by `seq ASC` (limit clamped to `[1, 500]`).
- `checkpoint`: `getLatestOpenUICheckpoint(...)` returned only when `partialContent.trim()` is non-empty; otherwise `null`.
- `404`: `{ "error": "Conversation not found." }` when the ID is absent or belongs to another workspace.

### 3.4 `PATCH /api/openui/conversations/[id]`

| Body Field | Validation | DB Method |
| :--- | :--- | :--- |
| `title` | Trim, collapse whitespace, max 120 chars; empty → `400 { "error": "Title cannot be empty." }` | `renameOpenUIConversation` |
| `archived` | Boolean; sets `archived` integer and `archived_at` ISO string or `NULL` | `archiveOpenUIConversation` |

If neither field is present → `400 { "error": "Nothing to update. Send a title and/or archived flag." }`. Returns `{ "conversation": OpenUIConversationRecord }`; `404` when absent.

### 3.5 `DELETE /api/openui/conversations/[id]`

Requires `controller` role. Deletes `openui_messages`, `openui_checkpoints`, then `openui_conversations` in a single transaction via `deleteOpenUIConversationPermanently(id, workspaceId)`. Returns `{ "ok": true, "id": "..." }` or `404 { "error": "Conversation not found." }`.

---

## 4. Checkpoint Endpoint

### `POST /api/openui/conversations/[id]/checkpoint`

Body:

```json
{
  "checkpointId": "optional-existing-checkpoint-id",
  "partialContent": "partial streamed OpenUI Lang program",
  "status": "interrupted",
  "viewMode": "ui",
  "caseId": "CASE-2026-001"
}
```

| Branch | Trigger | Behavior |
| :--- | :--- | :--- |
| Update | Non-empty trimmed `checkpointId` | `updateOpenUICheckpoint({ id: checkpointId, partialContent, status, workspaceId })`; `404 { "error": "Checkpoint not found." }` if missing; returns `{ checkpoint }`. The `[id]` path param is unused in this branch. |
| Create | No `checkpointId` | `createOpenUICheckpoint({ conversationId: id, viewMode, caseId, workspaceId })` (`404 { "error": "Conversation not found." }` if missing), then `updateOpenUICheckpoint` with `partialContent` and `status`; returns `{ checkpoint: updated ?? created }`. |

Defaults: `partialContent = ""`, `status = "interrupted"` (max 32 chars), `viewMode = "ui"`, `caseId = null`.

---

## 5. Fee Flags Endpoint

Fee flags are stored as append-only `workspace_audit_log` events with `action = "openui.fee_flag"`, not in a dedicated table.

### 5.1 `GET /api/openui/fee-flags`

Reads `listWorkspaceAuditEvents(workspaceId, 5000)`, filters `action === "openui.fee_flag"`, and reduces events into a map keyed by `` `${event.targetId}:${String(metadata.item ?? "")}` ``: `metadata.flagged === true` sets `{ caseId: event.targetId, ...metadata }`; falsy deletes the key. Returns `{ "flags": Record<string, unknown>[] }`.

> **Known limit:** `listWorkspaceAuditEvents` (`database.ts:267`) clamps `limit` to `Math.max(1, Math.min(500, Math.floor(limit)))`, so the `5000` argument yields at most the **500 most recent** audit events.

### 5.2 `POST /api/openui/fee-flags`

Requires `controller` role. Body: `{ caseId, item, flagged, charged?, expected? }`; `caseId`, `item`, and `flagged` are required (`400 { "error": "A case, fee item, and flag state are required." }` otherwise). Appends an audit event via `appendWorkspaceAuditEvent({ workspaceId, actorType: "user", action: "openui.fee_flag", targetType: "case", targetId: caseId, metadata: { item, flagged, charged: String(body.charged ?? ""), expected: String(body.expected ?? "") } })`. Returns `{ "ok": true, "caseId", "item", "flagged" }`.

---

## 6. Database Interface Summary

**Source:** [`src/core/db/database.ts:555-799`](../../src/core/db/database.ts)

| Method | Signature / Behavior |
| :--- | :--- |
| `createOpenUIConversation` | `(workspaceId?, title?) → OpenUIConversationRecord` · `randomUUID()`, title default `"New chat"`, max 120 |
| `getOpenUIConversation` | `(id, workspaceId?) → OpenUIConversationRecord \| null` · includes `messageCount` via subquery |
| `listOpenUIConversations` | `(workspaceId?) → OpenUIConversationRecord[]` · `ORDER BY updated_at DESC, rowid DESC`, includes archived |
| `appendOpenUIMessage` | `({ conversationId, role, content, viewMode?, caseId?, workspaceId? }) → OpenUIMessageRecord \| null` · transaction, `seq = MAX(seq)+1`; auto-renames `"New chat"` from first user message (collapsed whitespace, max 64), updates `updated_at` |
| `listOpenUIMessages` | `(conversationId, workspaceId?, limit = 200) → OpenUIMessageRecord[]` · `ORDER BY seq ASC`, clamped `[1, 500]` |
| `createOpenUICheckpoint` | `({ conversationId, viewMode?, caseId?, workspaceId? }) → OpenUICheckpointRecord \| null` · `status = "running"`, `partial_content = ""` |
| `updateOpenUICheckpoint` | `({ id, partialContent, status?, workspaceId? }) → OpenUICheckpointRecord \| null` · default status `"interrupted"`; `null` if zero changes |
| `getLatestOpenUICheckpointById` | `(id, workspaceId?) → OpenUICheckpointRecord \| null` |
| `getLatestOpenUICheckpoint` | `(conversationId, workspaceId?) → OpenUICheckpointRecord \| null` · `status IN ('running','interrupted','error')`, newest by `updated_at DESC, rowid DESC` |
| `deleteOpenUICheckpoint` | `(id, workspaceId?) → boolean` |
| `renameOpenUIConversation` | `(id, title, workspaceId?) → OpenUIConversationRecord \| null` · trim/collapse/max 120 |
| `archiveOpenUIConversation` | `(id, archived, workspaceId?) → OpenUIConversationRecord \| null` · sets `archived` + `archived_at` |
| `deleteOpenUIConversationPermanently` | `(id, workspaceId?) → boolean` · transaction deleting messages, checkpoints, then conversation |

---

## 7. Client Action & Tool Providers

**Source:** [`src/components/openui-live-view.tsx:700-849`](../../src/components/openui-live-view.tsx)

| `event.type` | Host Behavior | Backend Call |
| :--- | :--- | :--- |
| `open_evidence` | Opens `CaseInspectorModal` on the referenced case/tab | — (client navigation) |
| `flag_fee` | Sets or clears a fee flag | `POST /api/openui/fee-flags` |
| `resolve_breakpoint` | Approves, rejects, or stops a pending approval | `POST /api/breakpoints/{caseId}/resolve` |

| Tool Provider | Implementation |
| :--- | :--- |
| `get_selected_case` | `/api/history` (matching `caseId`) |
| `list_cases` | `/api/history` |
| `query_cases` | `/api/history` (client-side bounded filter) |
| `get_case_trace` | `/api/history` |
| `flag_fee` | `POST /api/openui/fee-flags` |
| `resolve_breakpoint` | `POST /api/breakpoints/{caseId}/resolve` |
