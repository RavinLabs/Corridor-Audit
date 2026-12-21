# OpenUI Lang Integration: End-to-End Engineering Guide

**CorridorAudit** integrates **`@openuidev/react-lang@1.3.1`** to transform cross-border payment reconciliation findings into live, streaming, interactive React interfaces instead of static walls of text.

![OpenUI Live Architecture](./assets/openui-live-architecture.svg)

---

## 1. Documentation Index

| Document | Scope |
| :--- | :--- |
| **[OpenUI Live Overview (this page)](./README.md)** | Architecture, data flow, streaming lifecycle, security, state persistence, and UI theming |
| **[Component Library Reference](./component-library.md)** | Complete specification of all 10 components in `src/lib/openui-corridor.tsx`, Zod props, and `onAction` contracts |
| **[Streaming API & Protocol](./streaming-protocol.md)** | `POST /api/openui/stream` contract, NDJSON event frames, multi-provider SSE adapters, thinking deltas, and error handling |

---

## 2. End-to-End Runtime Flow

```mermaid
sequenceDiagram
    actor User as Finance Operator
    participant UI as OpenUILiveView<br/>(/workspace/openui-live)
    participant API as POST /api/openui/stream
    participant Orch as CorridorOrchestrator<br/>(casesById / demo dataset)
    participant LLM as Configured LLM Provider<br/>(NVIDIA, OpenAI, Gemini, etc.)
    participant Ren as @openuidev/react-lang<br/>Renderer
    participant Mod as CaseInspectorModal &<br/>CorridorAudit APIs

    User->>UI: Ask question or click quick chip
    UI->>API: POST { prompt, mode, outputMode, caseId }
    API->>Orch: Load active case context (fallback to demo dataset if empty)
    API-->>UI: NDJSON meta { source, mode, caseId, engine, provider }
    API->>LLM: Stream chat completion (OpenUI Lang prompt + JSON context)
    loop Real-time SSE chunks
        LLM-->>API: reasoning_content / thought / thinking_delta
        API-->>UI: NDJSON thinking { text }
        LLM-->>API: content delta (OpenUI Lang program)
        API-->>UI: NDJSON replace { text } (markdown fences stripped)
        UI->>Ren: Update response prop (isStreaming=true)
        Ren-->>User: Progressively render live React components
    end
    LLM-->>API: finish_reason + [DONE]
    API-->>UI: NDJSON done
    User->>Ren: Click REVIEW REQUIRED / Evidence / Flag / Approve
    Ren->>UI: onAction(event)
    UI->>Mod: Open CaseInspectorModal, Raw Vault, or resolve breakpoint
```

---

## 3. Architectural Principles

1. **Zero Fallback Templates (100% Live LLM Generation):**
   Both **`Live UI`** (`outputMode: "openui"`) and **`Typical Chat`** (`outputMode: "chat"`) route strictly through the active LLM configured in **Settings > Providers**. If no API key is configured or the provider returns an error, the API emits an explicit `{ type: "error", message }` frame rather than silently substituting a hardcoded layout.
2. **Unrestricted Reasoning Freedom:**
   Reasoning models (such as `nvidia/nemotron-3.5-super-vl-120b-a12b`) run without artificial client-side timeouts or `max_tokens` caps on OpenAI-compatible and Gemini endpoints, streaming their live thinking deltas into a collapsible **Reasoning trace** panel before emitting OpenUI Lang.
3. **Interactive Action Closure:**
   Every rendered element connects directly to CorridorAudit's real workbench actions:
   - **`VerdictBanner`** case ID and **`REVIEW REQUIRED`** badge open `CaseInspectorModal` (`ledger` / `technical` tab).
   - **`EvidenceList`** cards (`INVOICE`, `PLATFORM_CSV`, `MT103`, `CAMT053`) open `CaseInspectorModal` (`preview` tab) or navigate to the **Raw Data Vault**.
   - **`FeeAuditTable`** rows fire `flag_fee` actions to mark line items for dispute.
   - **`SettlementGateCard`** dispatches `resolve_breakpoint` decisions (`approve`, `reject`, `stop`) to `POST /api/breakpoints/[caseId]/resolve` when a durable breakpoint is active.
4. **Before/After Comparison (`Burn this into OpenUI`):**
   Switching to **`Typical Chat`** invokes the same LLM on the exact same case context in plain-text markdown mode (`<MarkdownContent />`). Clicking **`Burn this into OpenUI`** transitions back to the live interactive OpenUI Lang canvas.

---

## 4. State Lifecycle & SSR-Safe Persistence

```mermaid
stateDiagram-v2
    [*] --> SSR_Empty: Initial server render
    SSR_Empty --> Hydrate: Client mount useEffect
    Hydrate --> Restored: sessionStorage found
    Hydrate --> AutoStream: No saved state
    AutoStream --> Thinking: NDJSON thinking deltas
    Thinking --> StreamingUI: NDJSON replace / chat_delta
    StreamingUI --> Interactive: NDJSON done (trace auto-collapses)
    Restored --> Interactive
    Interactive --> StreamingUI: New prompt or chip click
    Interactive --> Interactive: Tab switch (state preserved)
```

To prevent React hydration error `#418`, `OpenUILiveView` initializes all state identically during SSR and initial client render, restores `corridor-openui-live-state-v1` strictly inside a mount `useEffect`, and begins writing updates back to `sessionStorage` only after hydration completes (`hydratedRef.current === true`).

---

## 5. Key Files

| File | Responsibility |
| :--- | :--- |
| [`src/lib/openui-corridor.tsx`](../../src/lib/openui-corridor.tsx) | Custom 10-component OpenUI Lang vocabulary registered with `createLibrary()` |
| [`src/app/api/openui/stream/route.ts`](../../src/app/api/openui/stream/route.ts) | Streaming NDJSON API route with multi-provider SSE adapters and trailing buffer flush |
| [`src/components/openui-live-view.tsx`](../../src/components/openui-live-view.tsx) | Full `/workspace/openui-live` UI shell, quick chips, mode switcher, Reasoning trace, and action log |
| [`src/components/ui/select-box.tsx`](../../src/components/ui/select-box.tsx) | Rounded-square dropdown with `framer-motion` spring animation and chevron rotation |
| [`src/components/workspace-routes.ts`](../../src/components/workspace-routes.ts) | Registers `openui` view at `/workspace/openui-live` |
| [`src/core/security/public-origin.ts`](../../src/core/security/public-origin.ts) | Allows HTTP loopback origins (`localhost`, `127.0.0.1`, `[::1]`) during local `npm run start` |
| [`src/core/security/authorization.ts`](../../src/core/security/authorization.ts) | Treats same-port loopback origins as same-origin for local `POST` requests |
| [`src/app/globals.css`](../../src/app/globals.css) | Complete `html[data-theme="light"]` overrides for every OpenUI surface, gradient, badge, and text token |

---

## 6. Supported LLM Providers

| Provider | Protocol | Thinking Stream Field | Token Cap Policy |
| :--- | :--- | :--- | :--- |
| **NVIDIA NIM** | OpenAI-compatible SSE | `delta.reasoning_content` / `delta.reasoning` | Uncapped |
| **OpenAI** | OpenAI-compatible SSE | `delta.reasoning_content` / `delta.reasoning` | Uncapped |
| **Groq** | OpenAI-compatible SSE | `delta.reasoning_content` / `delta.reasoning` | Uncapped |
| **OpenRouter** | OpenAI-compatible SSE | `delta.reasoning_content` / `delta.reasoning` | Uncapped |
| **Ollama (local)** | OpenAI-compatible SSE | `delta.reasoning_content` / `delta.reasoning` | Uncapped |
| **Google Gemini** | Gemini `streamGenerateContent?alt=sse` | `part.thought === true` | Uncapped |
| **Anthropic** | Messages SSE | `content_block_delta` (`delta.thinking`) | `16000` (API requires field) |

---

## 7. Known Edge Cases & Fixes Applied

- **Loopback `403 Cross-origin request rejected`:** Fixed in `authorization.ts` and `public-origin.ts` so `localhost:1254` and `127.0.0.1:1254` match in both dev and local production (`npm run start`) modes while keeping non-loopback domains strictly HTTPS-only.
- **`404` on `/api/breakpoints/[caseId]/resolve`:** `OpenUILiveView` checks `casesMap[caseId]?.pending` before invoking the API; when no pending durable breakpoint exists, decisions log cleanly to the session action log without console errors.
- **Same-currency FX spread:** Enforced `spreadBps = 0` and `0%` bar width on same-currency legs (such as `EUR -> EUR` and `USD -> USD`).
- **Duplicate case options:** Dropdown options deduplicate by `caseId` before rendering.
- **Non-fatal prop validation warnings:** Partial enum tokens during streaming (such as `"l"` for `align`) log via `console.warn` instead of rendering a blocking red `Stream error` banner.
- **Trailing SSE buffer flush & `finish_reason`:** Flushes any final incomplete line after stream close, checks `message.content` in addition to `delta.content`, and prints `[Model stopped early: finish_reason=...]` inside the Reasoning trace when a provider terminates early.
