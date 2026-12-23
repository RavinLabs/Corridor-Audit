# 02 · OpenUI System Architecture

**Source:** [`src/components/openui-live-view.tsx`](../../src/components/openui-live-view.tsx) · [`src/app/api/openui/stream/route.ts`](../../src/app/api/openui/stream/route.ts) · [`src/core/db/`](../../src/core/db) · [`src/lib/openui-corridor.tsx`](../../src/lib/openui-corridor.tsx)
**Runtime:** Next.js 15 App Router + Node.js `node:sqlite` (`DatabaseSync`) + `@mozaik-ai/core@6.0.0` orchestrator

---

## 1. Layered Architecture

OpenUI Live is embedded inside the three-column CorridorAudit workbench (`workbench-grid`), not a separate application. Its client component lives inside the center `<main>` panel alongside the resizable bottom `WorkbenchTerminal`.

```mermaid
flowchart TB
    subgraph Shell["Workbench Shell · corridor-workspace.tsx"]
        Nav["Left Navigation<br/>--nav-width: 244px / 54px"]
        Main["Center Main Panel<br/>rounded-xl border"]
        Insp["Right Inspector<br/>--inspector-width: 320px / 540px"]
    end

    subgraph OpenUI["OpenUI Live · /workspace/openui-live"]
        Hist["History Push Panel<br/>w-72 / max-md:w-60<br/>slide-in/out"]
        Comp["Composer Banner<br/>sticky top-0 · p-5"]
        Surf["Streaming Surface<br/>Live UI"]
        Cache["sessionStorage<br/>corridor-openui-live-state-v1"]
    end

    subgraph API["Next.js Route Handlers · /api/openui"]
        Stream["POST /api/openui/stream<br/>NDJSON"]
        Convs["/api/openui/conversations<br/>GET·POST·GET[id]·PATCH·DELETE"]
        Ckpt["POST .../[id]/checkpoint"]
        Flags["/api/openui/fee-flags<br/>GET·POST"]
    end

    subgraph Domain["Domain & Data"]
        Orch["CorridorOrchestrator<br/>casesById · router"]
        Spec["OPENUI_LIBRARY_SPEC<br/>106 components / 12 groups"]
        DB[("SQLite · 25 tables<br/>openui_conversations<br/>openui_messages<br/>openui_checkpoints<br/>workspace_audit_log")]
        LLM["Live LLM Provider<br/>7 families"]
    end

    Nav --> Main
    Insp --> Main
    Main --> Hist
    Main --> Comp
    Main --> Surf
    Comp <--> Cache
    Comp --> Stream
    Comp --> Convs
    Surf --> Ckpt
    Surf --> Flags
    Stream --> Orch
    Stream --> Spec
    Stream --> LLM
    Stream <--> DB
    Convs <--> DB
    Ckpt <--> DB
    Flags <--> DB
    Hist <--> Convs
```

### 1.1 Grid and Rollup Contract

| Element | CSS Contract | Location |
| :--- | :--- | :--- |
| Workbench grid | `grid-template-columns: var(--nav-width, 244px) minmax(0, 1fr) var(--inspector-width, 320px)`; `gap-2` (8px); 380 ms transition | `globals.css:345-349`, `corridor-workspace.tsx:1219` |
| Center `<main>` | `relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border` | `corridor-workspace.tsx:1454` |
| Center scroll | `min-h-0 flex-1 overflow-y-auto px-3 pt-2 pb-4 md:px-5 lg:px-6 has-[aside]:pl-[7px]` | `corridor-workspace.tsx:1455` |
| Bottom terminal | Sibling of center scroll inside `<main>`; `minHeight: 180`, default `420`, max `78vh` | `corridor-workspace.tsx:1590-1629`, `workbench-terminal.tsx:140-168` |
| Mobile (`<768px`) | `.workbench-grid { grid-template-columns: minmax(0, 1fr) !important }`; mobile nav bar inside center | `globals.css:445-448`, `corridor-workspace.tsx:1456` |

---

## 2. Request / Streaming Sequence

```mermaid
sequenceDiagram
    actor U as Operator
    participant V as OpenUILiveView
    participant C as /api/openui/conversations
    participant S as /api/openui/stream
    participant O as CorridorOrchestrator / DB
    participant L as LLM Provider
    participant R as @openuidev/react-lang Renderer

    U->>V: Submit prompt (or Continue)
    alt No active conversation
        V->>C: POST { title: derivedTitleAtSend }
        C-->>V: { conversation }
    end
    V->>S: POST { prompt, caseId, conversationId, mode, appContext }
    S->>O: Load cases, trajectory, queue, approvals, last 12 messages, checkpoint
    S->>O: Append user message + create running checkpoint
    S-->>V: NDJSON meta { source, mode, caseId, engine, provider, checkpointId, conversationId }
    S->>L: Stream completion (system prompt from OPENUI_LIBRARY_SPEC + JSON context)
    loop Provider SSE chunks
        L-->>S: reasoning / thinking deltas
        S-->>V: NDJSON thinking { text }
        L-->>S: OpenUI Lang content deltas
        S-->>V: NDJSON replace { text }
        V->>R: Update response prop (isStreaming=true)
        S->>O: maybeSaveCheckpoint (throttled 2000 ms)
    end
    alt Invalid / incomplete OpenUI Lang
        S->>L: One repair pass with ≤20 formatted errors
        L-->>S: Repaired program
        S-->>V: NDJSON replace { text }
    end
    S->>O: Delete checkpoint, append assistant message
    S-->>V: NDJSON done
    V->>C: GET /api/openui/conversations/{id} (loadThread)
    U->>R: Click action (evidence / flag_fee / resolve_breakpoint)
    R-->>V: onAction(event)
    V->>O: CaseInspectorModal · /api/openui/fee-flags · /api/breakpoints/{caseId}/resolve
```

---

## 3. Module Boundaries

| Layer | File(s) | Responsibility |
| :--- | :--- | :--- |
| Route registry | [`src/components/workspace-routes.ts`](../../src/components/workspace-routes.ts) | Maps `openui` ↔ `/workspace/openui-live` |
| Workspace host | [`src/components/corridor-workspace.tsx`](../../src/components/corridor-workspace.tsx) | Supplies `casesMap`, `caseOrder`, `activeCaseId`, `actionLog`, `terminalEvents`, and inspector callbacks; listens for `corridor-openui-state` and `corridor-fee-flags-changed` |
| View controller | [`src/components/openui-live-view.tsx`](../../src/components/openui-live-view.tsx) | Composer, Live UI renderer, NDJSON reader, conversation & checkpoint UI, History drawer, auto-titling, action handlers, tool providers |
| Component vocabulary | [`src/lib/openui-corridor.tsx`](../../src/lib/openui-corridor.tsx), [`src/lib/openui-library-spec.json`](../../src/lib/openui-library-spec.json) | `createLibrary()` merges 86 unique upstream general/chat components with 20 app-specific components; generated `toSpec()` artifact. The same registered component definitions drive the prompt, parser, and React renderer. |
| Streaming API | [`src/app/api/openui/stream/route.ts`](../../src/app/api/openui/stream/route.ts) | Context assembly, system prompt generation, 3 provider adapters, validation/repair, checkpoint lifecycle |
| Persistence API | `src/app/api/openui/conversations/**`, `fee-flags/route.ts` | Workspace-scoped CRUD, checkpoints, append-only fee flags |
| Database | [`src/core/db/schema.ts`](../../src/core/db/schema.ts), [`src/core/db/database.ts`](../../src/core/db/database.ts) | DDL, 10 idempotent migrations, 13 OpenUI query methods |
| Theming | [`src/app/globals.css`](../../src/app/globals.css) | Library token sync (21 tokens × 2 themes) + dark-hex light overrides + keyframes |
| Verification | `scripts/generate-openui-spec.mjs`, `scripts/openui-smoke.mjs` | Spec generation, drift check, 4 valid offline fixtures + 1 invalid-program check + 3 live generation checks |

---

## 4. State Ownership & Persistence Tiers

| State | Owner | Storage | Lifetime |
| :--- | :--- | :--- | :--- |
| Conversation records & messages | Server | `openui_conversations`, `openui_messages` | Permanent until explicit delete |
| Archived flag & timestamp | Server | `openui_conversations.archived`, `archived_at` | Permanent until restore |
| Partial stream checkpoint | Server | `openui_checkpoints` | Running / interrupted / error; deleted on success |
| Fee flags | Server | `workspace_audit_log` (`action = "openui.fee_flag"`) | Append-only audit chain |
| Active conversation ID | Client | `localStorage["corridor-openui-active-conversation-v1"]` | Across sessions |
| Composer/response/thinking/viewMode cache | Client | `sessionStorage["corridor-openui-live-state-v1"]` | Across tab switches & refreshes |
| Right panel tabs | Client | `localStorage["corridor-right-panel-tabs-v1"]` | Across sessions |
| Layout (collapsed panels, terminal height) | Client | `localStorage["corridor-workbench-layout"]` | Across sessions |
| Theme | Client + cookie | `localStorage["corridor-theme"]`, cookie `corridor-theme` | Across sessions |
| Transient streaming state | React refs/state | `abortRef`, `checkpointIdRef`, `workContextRef`, `manualTitleIdsRef` | Component lifetime |

SSR safety: `hydratedRef` gates all `sessionStorage` writes until the mount `useEffect` restores cached state, preventing React hydration error `#418`.

---

## 5. Security & Trust Boundaries

| Concern | Control | Source |
| :--- | :--- | :--- |
| Authentication & roles | `authorizeCorridorRequest` with `viewer`/`controller` minimum roles; `workspaceScoped: true` for all routes except `stream` | `src/core/security/authorization.ts` |
| Cross-origin & CSRF | Loopback HTTP origins allowed for local production; non-loopback strictly HTTPS; `Origin` / `sec-fetch-site` checks on mutations | `public-origin.ts`, `authorization.ts` |
| Rate limiting | Per `(workspaceId, sub, bucketClass)`: read 120/min, mutation 30/min, upload 10/min, provider_sync 6/min | `authorization.ts` |
| Workspace isolation | All conversation, checkpoint, and fee-flag queries filtered by `workspace_id`; `ON DELETE CASCADE` from `workspaces` | `schema.ts`, `database.ts` |
| Data grounding | `rawText` omitted from `contextPayload`; `rawExcerpt` clipped to 220 chars; prompt forbids unverified case claims | `stream/route.ts` |
| Audit integrity | Fee flags appended to SHA-256 chained `workspace_audit_log` (`previous_hash` seeded with `"GENESIS"`), 4 KB metadata cap | `database.ts:204` |
| Streaming cancellation | `AbortController` passed to `fetch`, propagated through `request.signal` to upstream LLM | `openui-live-view.tsx`, `stream/route.ts` |

> **Known boundary:** `/api/openui/stream` reads the shared orchestrator state and is intentionally not `workspaceScoped`; under Cognito auth, non-default workspaces calling it receive HTTP `503`. See [07-engineering-decisions.md](07-engineering-decisions.md) for the trade-off.
