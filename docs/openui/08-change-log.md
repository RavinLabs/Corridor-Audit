# OpenUI Development Chronology & Change Log

**Scope:** Every commit from `b4ba903` (first OpenUI Lang integration, 2026-12-21) through `18edc04` (2026-12-22), plus the uncommitted layout alignment finalized on 2026-12-22.
**Total:** 61 commits in 5 delivery phases · 39 commits on 2026-12-21, 22 on 2026-12-22.

---

## 1. Delivery Phases at a Glance

| Phase |Range| Commits | Focus | Outcome |
| :--- | :--- | ---: | :--- | :--- |
| **P1 — Foundation** | `b4ba903^..e8fd04d` | 25 | Live LLM OpenUI Lang streaming, thinking deltas, Typical Chat, light theme, SSR-safe hydration | Zero-fallback live generation with persisted session state |
| **P2 — Workbench & Hardening** | `e8fd04d..b3ec974` | 14 | Right inspector tab chrome, fee-flags tab, trajectory cache, pinned deps, spec + smoke gate | Production hardening phases 0–3 and engineering docs |
| **P3 — Composer & Motion** | `b3ec974..01cdcb3` | 8 | Uncapped output, clean composer, `WaveSpinner`, animated Stream button and mode toggle | Focused single-banner composer |
| **P4 — Conversations & Checkpoints** | `01cdcb3..33e366f` | 9 | SQLite conversations/messages, History sidebar, Stop/Continue checkpoints, archive system | Persistent, interruptible, manageable chat threads |
| **P5 — Layout & Auto-Naming** | `33e366f..HEAD` | 5 | Push-panel convergence, symmetric spacing, work-based conversation titles | Aligned History panel and accurate thread names |

```mermaid
pie showData
    title Commit Distribution by Delivery Phase (61 commits)
    "P1 Foundation" : 25
    "P2 Workbench & Hardening" : 14
    "P4 Conversations & Checkpoints" : 9
    "P3 Composer & Motion" : 8
    "P5 Layout & Auto-Naming" : 5
```

```mermaid
gantt
    title OpenUI Delivery Timeline (2026-12-21 - 2026-12-22)
    dateFormat YYYY-MM-DD
    axisFormat %b %d
    section Foundation
    P1 Live LLM streaming & theming :done, p1, 2026-12-21, 1d
    section Hardening
    P2 Inspector & production gates :done, p2, after p1, 1d
    section Composer
    P3 Clean composer & WaveSpinner :done, p3, after p2, 1d
    section Persistence
    P4 Conversations & checkpoints :done, p4, after p3, 1d
    section Polish
    P5 Layout & auto-naming :done, p5, after p4, 1d
    Alignment pass (16px frame / 8px top) :done, p6, after p5, 1d
```

---

## 2. Phase 1 — Live LLM Foundation (25 commits, 2026-12-21)

Established Burn The Chat as a **pure live LLM** OpenUI Lang streaming view: no template fallbacks, no artificial timeouts, and full reasoning visibility.

| Commit | Type | Summary |
| :--- | :--- | :--- |
| `b4ba903` | feat | Add OpenUI Lang streaming reconciliation view (Burn The Chat) |
| `52d8fc7` | fix | Allow loopback `localhost`/`127.0.0.1` same-port origin for local POST requests |
| `f3bb1e9` | fix | Avoid 404 breakpoint calls with no pending approval; fix 0 bps same-currency FX |
| `baedf33` | fix | Render 0% bar width when FX spread is 0 bps |
| `04d2a59` | feat | Smart auto-selection of highest-impact case per quick prompt chip |
| `cdb04ed` | feat | Stream live LLM-generated OpenUI Lang from configured provider with automatic fallback |
| `d107f1a` | style | Replace native select with rounded-square `SelectBox` |
| `c7ceaad` | style | Full light-theme overrides for OpenUI Live view and components |
| `9871d5a` | fix | Allow loopback HTTP origin under production `next start` |
| `a9cf2e7` | style | Framer-motion open/close animations for `SelectBox` dropdown |
| `6c79e5f` | style | Tune `SelectBox` spring animation |
| `269d03f` | style | Remove header debug pills, rounded-square badges, deduplicate dropdown cases |
| `3bc2b62` | copy | Remove em-dashes from OpenUI Live UI and stream prompts |
| `ae74641` | feat | Stream real-time LLM thinking/reasoning deltas |
| `590533c` | fix | Render Typical Chat comparison text with `MarkdownContent` |
| `215bf8c` | feat | Stream real live LLM plain-text chat in Typical Chat tab with thinking deltas |
| `256d1a7` | feat | Persist OpenUI Live session state across tab switches and refreshes (`sessionStorage`) |
| `5dae2e5` | fix | Raise live LLM timeout and token budget for reasoning models |
| `f0a234d` | feat | Remove artificial LLM timeout and `max_tokens` cap |
| `4c51982` | feat | Remove all fallback templates; 100% pure live LLM OpenUI Lang & chat streaming |
| `e4a2b1c` | fix | Hydrate `sessionStorage` state in `useEffect` to prevent React `#418` |
| `1e7b4bc` | fix | Flush trailing SSE buffer, check `message.content`, report `finish_reason` |
| `3ced6ae` | feat | Make `REVIEW REQUIRED` and evidence cards open `CaseInspectorModal` end-to-end |
| `4da0f76` | fix | Treat non-fatal OpenUI prop validation warnings as console warnings |
| `e8fd04d` | docs | Add Burn The Chat integration guide, Mermaid diagram, and component reference to `README.md` |

---

## 3. Phase 2 — Workbench Integration & Hardening (14 commits, 2026-12-21)

Connected OpenUI fee flags to the inspector, hardened the runtime shell, and introduced the spec/smoke verification gate.

| Commit | Type | Summary |
| :--- | :--- | :--- |
| `a0543ef` | docs | Add complete OpenUI Lang engineering docs, Mermaid diagrams, and SVG architecture figure |
| `1c00ae3` | style | Lock graph grid background with `background-attachment: fixed` |
| `bbe85a5` | style | Align Run Trace outer shell to a single `rounded-xl` container |
| `5a060da` | perf | Incremental AES-256-GCM trajectory cache, lazy `/api/history`, parallel startup |
| `543a931` | fix | Enforce `minHeight` on bottom drawer, pointer-capture resize, remove sticky header overlap |
| `bffbf4e` | fix | Ensure `WorkbenchTerminal` `minHeight: 180px` and non-overlapping header |
| `4666562` | fix | Prevent terminal `focus()` from scrolling drawer shell and hiding drag handle |
| `d89f6db` | fix | Set `Secure` cookie only on HTTPS so local HTTP sign-in works under `next start` |
| `d40ae8a` | feat | Flagged disputes tab in right inspector linked to `/api/openui/fee-flags` |
| `86d208b` | feat | Right inspector upgraded to closeable browser-tab chrome (Start launcher, Split, Fullscreen) |
| `2b9c127` | fix | Start right panel with Start tab; persist open/closed tabs in `localStorage` |
| `cf98867` | style | Fix light-mode hover color on right panel tabs; hide tab strip scrollbar |
| `ce5f5f3` | chore | Baseline before OpenUI production hardening phases |
| `b3ec974` | feat | Hardening phases 0–3: pinned deps, generated spec, smoke gate, context trim, continuation+logging, `query_cases` tool, temperature split, `Sparkline`/`ProgressBar`/`Heatmap`/`Gauge`/`VisualPlaceholder` |

---

## 4. Phase 3 — Composer & Motion Polish (8 commits, 2026-12-22)

Simplified the composer banner and added the signature running-state animations.

| Commit | Type | Summary |
| :--- | :--- | :--- |
| `92bc6ee` | fix | Remove self-imposed output token cap; provider default decides length |
| `ef70f9b` | fix | Teach model proportionate single-shot length (complete response, no filler) |
| `0c52a06` | fix | Remove quick-prompt chips and banner badges |
| `760a084` | fix | Remove flagged-fees button and banner heading/paragraph |
| `3b5c4cf` | feat | Animated running state for Stream button (shimmer sweep, bouncing dots, sliding progress bar) |
| `0598407` | feat | Port gaia `WaveSpinner` (4×4 rounded) to Stream button and reasoning panels; remove circle spinners in OpenUI Live and Live Agent Stream |
| `ee35304` | feat | Real composer layout inside banner: full-width writing area, bottom row with case picker / mode buttons / Stream button |
| `01cdcb3` | feat | Sliding motion toggle for mode buttons; icon-only Stream button with `WaveSpinner` |

---

## 5. Phase 4 — Persistent Conversations & Checkpoints (9 commits, 2026-12-22)

Moved conversation history out of ephemeral UI state into SQLite and made streaming interruptible and resumable.

| Commit | Type | Summary |
| :--- | :--- | :--- |
| `e6cd090` | feat | Persistent conversations end-to-end: SQLite `openui_conversations`/`openui_messages`, stream memory + persistence, thread UI with `New chat`, History tab grouped by Today / Previous 7 days / Older than a week |
| `f0711f4` | fix | Move History into OpenUI Live as inner left sidebar (toggle in composer row, `New chat` inside sidebar); remove left-nav History page |
| `81f2a63` | feat | Interruptible streaming with persistent checkpoints: Stop anytime, checkpoint saved continuously/on error, Continue resumes with history + partial output, Stop/Send/Continue button states |
| `a59f7ed` | fix | History as full-height drawer overlay inside middle panel; readable user bubble in light theme |
| `0ed044e` | fix | Anchor History drawer to full middle-panel width (flush left, no centred-container offset) |
| `412717f` | fix | History drawer via portal into middle panel; fixed full-height, internal list scrolling, header/`New chat` stay put |
| `274f25e` | fix | Pin composer banner sticky at top of middle panel |
| `2818927` | fix | History as push panel (not overlay) with slide-in motion and internal list scroll |
| `33e366f` | feat | Archive system: rename / archive / restore / delete-permanent icon actions, `Archived` section, DB columns + migration (`ensureOpenUIConversationArchiveColumns`), `PATCH`/`DELETE` APIs |

---

## 6. Phase 5 — Layout Convergence & Auto-Naming (5 commits, 2026-12-22)

Resolved the remaining alignment and naming issues introduced by the push-panel History design.

| Commit | Type | Summary |
| :--- | :--- | :--- |
| `dcbe778` | fix | History drawer anchored in middle panel (portal, fixed in place, internal list scroll only) with slide-in/out; terminal header stays on top |
| `1c4a781` | fix | History panel as push panel beside the middle area; root height-constrained, middle re-centers and scrolls internally, panel fixed with slide in/out animation |
| `b1c29df` | fix | Remove unequal 44px bottom strip: drop root `pb-8`, add `pb-3` inside middle scroll content to match History list padding |
| `d158df3` | fix | Remove excess right-side dead space when History is open: middle content fills remaining width instead of `max-w-6xl` centered; centered column kept when closed |
| `18edc04` | feat | Accurate work-based auto-naming: invoice ID + corridor (+ verdict status) of attached case, refined when server resolves the case; cleaned word-boundary prompt excerpt fallback; manual renames protected; `"New chat"` placeholders renamed on first send |

---

## 7. Post-Commit Layout Alignment (2026-12-22)

Final geometry adjustments applied after `18edc04` and included in the current working tree:

| Change | File | Effect |
| :--- | :--- | :--- |
| Equal 16px left gap | `src/components/corridor-workspace.tsx` | `has-[aside]:pl-[7px]` on main scroll container: `gap-2` 8px + `<main>` 1px border + 7px padding = 16px, matching `gap-4` on the right |
| Sticky composer top alignment | `src/components/openui-live-view.tsx` | `sticky top-0` on hero header removes the extra 12px `top-3` offset so both panel top edges align |
| Symmetric 16px vertical frame | `src/components/corridor-workspace.tsx` | `py-4` top/bottom padding; removed `-mt-1` nudge from History `<aside>` |
| Compact 8px top gap | `src/components/corridor-workspace.tsx` | `pt-3 pb-4` → `pt-2 pb-4`: top reduced to 8px for both composer and History panel while keeping them equal; left, right, and bottom remain 16px |

See [04-ui-layout-and-theming.md](04-ui-layout-and-theming.md) for the complete spacing contract and visual figure.

---

## 8. Verification Milestones

| Check | Command | Introduced |
| :--- | :--- | :--- |
| Spec drift + offline OpenUI Lang fixtures | `npm run openui:smoke` | `b3ec974` |
| Live generation smoke (dashboard + case audit) | `npm run openui:smoke -- --live` | `b3ec974` |
| Regenerate component library spec | `npm run openui:spec` | `b3ec974` |

## Current Component Library Update (2026-12-23)

- Expanded the generated spec to **106 model-callable components in 12 groups**: 86 unique upstream general/chat components and 20 app-specific settlement and visual components.
- Added registered `Thumbnail`, `Banner`, `FlowDiagram`, `Infographic`, and `ThemeFrame` components. Existing image, gallery, chart, table, form, card, and conversation-block components are part of the same model-visible spec.
- Documented that component choice is relevant to the request and supplied information. Real case values and evidence stay grounded in context/tools/calculations; image URLs must be real and supplied or clearly relevant; theme palettes are controlled.
- Updated verification coverage to 4 valid offline fixtures, 1 invalid-program rejection check, and 3 live prompt checks (dashboard, case audit, and banner/thumbnail composition).
- Updated the root, architecture, developer, production-state, OpenUI API, operations, theming, and component-library documentation to use the current component and renderer contract.
| TypeScript validation | `npm run typecheck` | Core |
| Test suite | `npm test` | Core (21 test files) |
