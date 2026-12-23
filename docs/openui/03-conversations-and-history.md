# 03 · Conversations, Checkpoints & History

**Source:** [`src/core/db/schema.ts:405-442`](../../src/core/db/schema.ts) · [`src/core/db/database.ts:92-125,555-799`](../../src/core/db/database.ts) · [`src/components/openui-live-view.tsx`](../../src/components/openui-live-view.tsx)
**Introduced:** `e6cd090` (persistence), `81f2a63` (checkpoints), `33e366f` (archive), `18edc04` (auto-naming) — all 2026-12-22

---

## 1. Data Model

```mermaid
erDiagram
    WORKSPACES ||--o{ OPENUI_CONVERSATIONS : "owns (ON DELETE CASCADE)"
    OPENUI_CONVERSATIONS ||--o{ OPENUI_MESSAGES : "has (ON DELETE CASCADE)"
    OPENUI_CONVERSATIONS ||--o{ OPENUI_CHECKPOINTS : "resumes via (ON DELETE CASCADE)"
    WORKSPACES ||--o{ WORKSPACE_AUDIT_LOG : "appends fee flags"

    OPENUI_CONVERSATIONS {
        text id PK
        text workspace_id FK
        text title
        integer archived "DEFAULT 0"
        text archived_at "nullable ISO"
        text created_at
        text updated_at
    }
    OPENUI_MESSAGES {
        text id PK
        text conversation_id FK
        text workspace_id FK
        text role "CHECK ('user','assistant')"
        text content
        text view_mode "DEFAULT 'ui'"
        text case_id "nullable"
        integer seq
        text created_at
    }
    OPENUI_CHECKPOINTS {
        text id PK
        text conversation_id FK
        text workspace_id FK
        text status "DEFAULT 'running'"
        text partial_content "DEFAULT ''"
        text view_mode "DEFAULT 'ui'"
        text case_id "nullable"
        text created_at
        text updated_at
    }
    WORKSPACE_AUDIT_LOG {
        text workspace_id PK
        integer sequence PK
        text event_id
        text occurred_at
        text actor_type
        text actor_role
        text action "openui.fee_flag"
        text target_type
        text target_id
        text metadata_json "item · flagged · charged · expected"
        text previous_hash
        text event_hash
    }
```

### 1.1 Indexes and Migration

| Index | Columns | Purpose |
| :--- | :--- | :--- |
| `idx_openui_messages_conversation` | `(conversation_id, seq)` | Ordered thread loading (`ORDER BY seq ASC`) |
| `idx_openui_conversations_updated` | `(workspace_id, updated_at DESC)` | History list sorting |
| `idx_openui_checkpoints_conversation` | `(conversation_id, updated_at DESC)` | Latest resumable checkpoint lookup |

`ensureOpenUIConversationArchiveColumns()` (`database.ts:197-202`) is an idempotent `PRAGMA table_info(openui_conversations)` migration that adds `archived INTEGER NOT NULL DEFAULT 0` and `archived_at TEXT` to databases created before `33e366f`.

---

## 2. Conversation Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Placeholder: handleNewChat / first send<br/>POST /conversations
    Placeholder --> AutoNamed: deriveConversationTitle<br/>PATCH on first send or meta caseId
    Placeholder --> ManualNamed: Inline rename (Pencil)
    AutoNamed --> ManualNamed: Inline rename<br/>manualTitleIdsRef.add(id)
    AutoNamed --> AutoNamed: meta caseId refinement<br/>(blocked if manual)
    ManualNamed --> ManualNamed: Auto-rename suppressed permanently
    AutoNamed --> Active: Row click / loadThread<br/>GET /conversations/{id}
    ManualNamed --> Active
    Active --> Streaming: runStream (runSeq + checkpoint)
    Streaming --> Streaming: maybeSaveCheckpoint (2000 ms)
    Streaming --> Active: done → delete checkpoint<br/>append assistant message
    Streaming --> Interrupted: Stop / Abort / Error → status interrupted
    Interrupted --> Streaming: Continue (checkpoint + last 12 messages)
    Active --> Archived: PATCH { archived: true }
    Archived --> Active: PATCH { archived: false }
    Active --> Deleted: DELETE (controller, confirm dialog)
    Archived --> Deleted: DELETE (controller, confirm dialog)
    Deleted --> [*]: CASCADE messages + checkpoints
```

![Conversation Lifecycle, Auto-Naming & Resume](./assets/conversation-lifecycle.svg)

### 2.1 Creation and Loading

| Operation | Trigger | API | Client Behavior |
| :--- | :--- | :--- | :--- |
| Create on first send | `runStream` when `activeConversationId` is null | `POST /api/openui/conversations` with `{ title: derivedTitleAtSend }` | Stores `ACTIVE_CONVERSATION_KEY`, sets `activeConversationId` and title |
| New chat | `New chat` button in History header | `POST /api/openui/conversations` | Aborts active stream, derives initial title from selected case, clears `turns`, `prompt`, `openuiResponse`, `rawText`, `thinkingText`, `error`, `resolvedCaseId` |
| Load thread | History row click or `corridor-openui-conversation` event | `GET /api/openui/conversations/{id}` (`cache: "no-store"`) | Pairs `user` + following `assistant` messages into `ConversationTurn[]`; orphan assistant becomes a turn with empty `userText`; restores `checkpoint` if `partialContent.trim()`; clears live response fields |
| Message pairing | `loadThread` | — | Query limit 500 (`listOpenUIMessages`); stream memory uses last 12 of 24 |

---

## 3. Work-Based Auto-Naming (`18edc04`)

Titles are derived from **actual work** (the case attached to the prompt), not generic prompt text, and never overwrite a manual rename.

```mermaid
flowchart TD
    A["deriveConversationTitle(prompt, caseId, casesMap, caseOrder)"] --> B{"caseId in casesMap<br/>or only one case?"}
    B -->|Yes| C["invoiceId = terms.invoiceId<br/>|| verdict.invoiceId<br/>|| title /(...)/<br/>|| caseId"]
    C --> D["Append corridor if ≤24 chars"]
    D --> E["Append CASE_STATUS_LABELS[verdict.status]"]
    E --> F["Pop trailing parts while<br/>joined length > 56; slice(0,56)"]
    B -->|No| G["cleanPromptTitle:<br/>collapse whitespace, strip<br/>please/can you/could you/kindly"]
    G --> H{length ≤ 48?}
    H -->|Yes| I["Return cleaned prompt<br/>or 'New chat'"]
    H -->|No| J["Truncate at last space<br/>if > 24, append …"]
```

### 3.1 Status Label Mapping

| `verdict.status` | Title Fragment |
| :--- | :--- |
| `CLEAN` | `Clean` |
| `RECOVERABLE_FEE_VIOLATION` | `Fee violation` |
| `VARIANCE_DETECTED` | `Variance detected` |
| `VARIANCE_WITHIN_THRESHOLD` | `Variance within threshold` |
| `EVIDENCE_INCOMPLETE` | `Evidence incomplete` |
| `DUPLICATE_WIRE` | `Duplicate wire` |
| `ORPHAN_MATCHED` | `Orphan matched` |
| `FX_MARKUP_ALERT` | `FX markup alert` |
| `ABORTED_BY_OPERATOR` | `Aborted` |
| `REVIEW_REQUEST_INVALIDATED` | `Review invalidated` |

Example: `CASE-2026-001 · EUR → USD · Fee violation`.

### 3.2 Auto-Rename Guard

`mayAutoRename(id)` permits an automatic title change only when all hold:

1. `id` is non-null;
2. `id` is **not** in `manualTitleIdsRef` (populated by `commitRename` on every manual rename);
3. At least one of: `createdNow`, `titleBeforeSend === "New chat"`, `titleBeforeSend === derivedTitleAtSend`, or `autoTitleByIdRef.get(id) === titleBeforeSend`.

`applyAutoTitle` skips empty or `"New chat"` values, updates `activeConversationTitle` and the local `conversations` array, and issues a fire-and-forget `PATCH /api/openui/conversations/{id}` with `{ title }`.

Refinement points: before send on a `"New chat"` placeholder; on `meta` when the server resolves `evt.caseId`; after `loadThread` completion using `resolvedCaseIdAtMeta`; and initial title in `handleNewChat`.

> **Database-level fallback:** `appendOpenUIMessage` also auto-renames a `"New chat"` conversation from the first user message (whitespace collapsed, max 64 chars) if the client did not set a title.

---

## 4. Interruptible Streaming & Checkpoints

### 4.1 Checkpoint Fields and Statuses

| Status | Set By | Meaning | Retained? |
| :--- | :--- | :--- | :--- |
| `running` | Stream start & `maybeSaveCheckpoint` (2,000 ms throttle) | Active generation | Yes while streaming |
| `interrupted` | `handleStop` or abort | Operator cancelled | Yes, until Continue or new send |
| `error` | Stream error path | Provider/validation failure | Yes, until Continue or new send |
| *(deleted)* | Successful `done` | Generation completed | No |

`getLatestOpenUICheckpoint` selects `status IN ('running','interrupted','error')` ordered by `updated_at DESC, rowid DESC`. `GET /api/openui/conversations/[id]` returns the checkpoint only when `partialContent.trim()` is non-empty.

### 4.2 Stop / Continue Contract

**Stop (`handleStop`):**
1. Captures the partial OpenUI Lang response and `cpId = checkpointIdRef.current`.
2. Calls `abortRef.current?.abort()`.
3. If `convId && cpId && partial.trim()`, sets local `checkpoint` state with `viewMode = "ui"` and posts `{ checkpointId, partialContent, status: "interrupted", viewMode, caseId }` to `/api/openui/conversations/{id}/checkpoint`.

**Continue (`handleContinue`):**
1. Restores `viewMode("raw") + setRawText(checkpoint.partialContent)` for `raw`/`chat` checkpoints; otherwise `viewMode("ui") + setOpenuiResponse(...)`.
2. Enables the reasoning trace (`setShowThinking(true)`).
3. Calls `runStream("Continue exactly where you left off. Complete the previous response from the saved checkpoint and return the complete finished result.")`.

On the server, `resumeCheckpoint.partialContent.slice(0, 6000)` is injected into `contextPayload.checkpoint` and `checkpointNote`, so the model retains both history and partial output. Successful completion deletes both active and resumed checkpoints.

**Legacy compatibility:** New requests and checkpoints use the Live UI and OpenUI Lang. The `raw`/`chat` branch above only preserves records created by earlier versions; there is no current Typical Chat selector or plain-text stream branch.

---

## 5. History Panel Behavior

### 5.1 Grouping and Row Anatomy

`groupConversationLabel(updatedAt)` places non-archived conversations into:

| Group | Rule |
| :--- | :--- |
| `Today` | `t >= startToday` (local midnight) |
| `Previous 7 days` | `startToday - 7 * 86_400_000 <= t < startToday` |
| `Older than a week` | `t < startToday - 7 * 86_400_000` |
| `Archived` | Separate section below, sorted by `archivedAt DESC` |

Each row displays title (`text-[11px] font-bold truncate`), metadata (`{messageCount} messages · {new Date(updatedAt).toLocaleString()}` at `text-[9.5px]`), and three icon actions:

| Icon | Action | API | Guard |
| :--- | :--- | :--- | :--- |
| Pencil | Inline rename (Enter / Escape / blur / Save check) | `PATCH { title }` | Adds `id` to `manualTitleIdsRef`; empty title ignored |
| Archive / ArchiveRestore | Toggle `archived` | `PATCH { archived }` | Optimistic update sets `archivedAt` to ISO or `null` |
| Trash2 | Delete permanently | `DELETE` | `window.confirm('Delete "<title>" permanently? This cannot be undone.')`; requires `controller` role; if active, clears active state and removes `ACTIVE_CONVERSATION_KEY` |

### 5.2 Cross-Component Events

| Event | Direction | Purpose |
| :--- | :--- | :--- |
| `corridor-openui-state` | `OpenUILiveView` → `CorridorWorkspace` | Syncs `openuiActionLog` and fee-flag refresh |
| `corridor-openui-conversation` | Host → `OpenUILiveView` | Opens a conversation by `{ id }` |
| `corridor-fee-flags-changed` | `OpenUILiveView` / `CorridorWorkspace` → listeners | Refreshes fee-flag state |

Layout geometry, widths, and padding for the History push panel are specified in [04-ui-layout-and-theming.md](04-ui-layout-and-theming.md).
