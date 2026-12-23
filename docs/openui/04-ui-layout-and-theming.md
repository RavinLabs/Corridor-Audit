# 04 · UI Layout, Spacing Contract & Theming

**Source:** [`src/components/corridor-workspace.tsx:1454-1455`](../../src/components/corridor-workspace.tsx) · [`src/components/openui-live-view.tsx:1024-1126`](../../src/components/openui-live-view.tsx) · [`src/app/globals.css`](../../src/app/globals.css)
**Current as of:** 2026-12-22 layout alignment (post `18edc04`)

---

## 1. Layout Structure

OpenUI Live renders a two-column inline flex row inside the center `<main>` scroll area. History is an **inline push panel** (not a portal/overlay): opening it narrows the middle column, which scrolls internally while the composer banner stays pinned at the top.

```mermaid
flowchart LR
    subgraph Main["center main scroll · corridor-workspace.tsx:1455<br/>px-3 pt-2 pb-4 md:px-5 lg:px-6 has-[aside]:pl-[7px]"]
        direction LR
        gapL["16px<br/>left gap"]
        subgraph Row["OpenUI root · flex h-full w-full gap-4"]
            H["History aside<br/>w-72 (288px) / max-md:w-60 (240px)<br/>rounded-2xl border shadow-xl"]
            gapR["16px<br/>gap-4"]
            M["Middle column<br/>min-w-0 flex-1 overflow-y-auto<br/>inner: w-full space-y-4 pb-3<br/>(mx-auto max-w-6xl ONLY when closed)"]
        end
        gapB["16px<br/>bottom padding"]
    end
    gapL --> H
    H --> gapR
    gapR --> M
    M --> gapB
```

![History Panel Layout Geometry](./assets/history-layout-geometry.svg)

---

## 2. Exact Spacing Contract

The operator-facing alignment goal is a **16px frame around the History panel on left, right, and bottom**, with a **compact, equal 8px top gap** shared by the History panel and the composer banner.

| Edge | Pixels | Formula / Classes | Source |
| :--- | ---: | :--- | :--- |
| **Left** (left sidebar → History) | **16px** | `gap-2` 8px + `<main>` 1px border + `has-[aside]:pl-[7px]` 7px | `corridor-workspace.tsx:1219,1454-1455` |
| **Top** (main inner top → History & composer) | **8px** | `pt-2` 8px on center scroll; composer uses `sticky top-0`; no negative margin on `<aside>` | `corridor-workspace.tsx:1455`, `openui-live-view.tsx:1084,1029` |
| **Bottom** (History → main inner bottom) | **16px** | `pb-4` 16px on center scroll; flex stretch keeps aside bottom flush | `corridor-workspace.tsx:1455` |
| **Right** (History → middle column) | **16px** | `gap-4` on `flex h-full w-full gap-4` | `openui-live-view.tsx:1025` |
| History internal left/right padding | 12px | `px-3` on header, list; `mx-3` on `New chat` button | `openui-live-view.tsx:1035,1050,1055` |
| History list bottom padding | 12px | `pb-3` (matches middle inner `pb-3`) | `openui-live-view.tsx:1055,1082` |
| Section / row spacing | 12px / 6px | `space-y-3` between groups; `space-y-1.5` within group | `openui-live-view.tsx:1055,1064,1071` |
| Middle content vertical spacing | 16px | `space-y-4` | `openui-live-view.tsx:1082` |
| Composer banner padding | 20px | `p-5` | `openui-live-view.tsx:1084` |
| Controls row top margin | 12px | `mt-3` | `openui-live-view.tsx:1106` |

### 2.1 Alignment Evolution (Why These Values)

| Commit / Pass | Problem | Resolution |
| :--- | :--- | :--- |
| `b1c29df` | Unequal 44px bottom strip (`pb-8`) | Dropped root `pb-8`; added `pb-3` inside middle scroll to match History list padding |
| `d158df3` | Excess right-side dead space when History open (`max-w-6xl` centered) | Middle content fills remaining width; `mx-auto max-w-6xl` kept only when History closed |
| `1c4a781` | Overlay/portal anchoring conflicts | Inline push panel, root height-constrained, internal middle scroll |
| `274f25e` | Composer scrolled away | `sticky top-3 z-[4]` on hero banner |
| Layout pass 1 | Left gap was 21–33px (`gap-2` + `px-3/md:px-5/lg:px-6`), not equal to 16px right gap | `has-[aside]:pl-[7px]` → 8 + 1 + 7 = 16px |
| Layout pass 2 | `sticky top-3` pushed composer 12px lower than History top | Changed to `sticky top-0` → both top edges aligned |
| Layout pass 3 | Top 8px vs bottom 12px after `-mt-1` nudge | Removed `-mt-1`, set `py-4` → 16px top and bottom |
| Layout pass 4 | Top 16px still felt roomy | `py-4` → `pt-3 pb-4` (12px top), then `pt-2 pb-4` (**8px top**) |

> **CSS specificity note:** `.has-\[aside\]\:pl-\[7px\]:has(aside)` has higher specificity than `.md\:px-5` / `.lg\:px-6`, so `padding-left: 7px` wins at every breakpoint while right and vertical padding remain breakpoint-responsive.

---

## 3. Responsive Widths & Breakpoints

| Width / Setting | Value | Applies To |
| :--- | :--- | :--- |
| Left nav (`--nav-width`) | `244px` expanded, `54px` collapsed | `md:` and up |
| Right inspector (`--inspector-width`) | `320px` default, `min(540px, 45vw)` split, `48px` collapsed | `md:` and up |
| History panel (`w-72`, `max-md:w-60`, `max-w-[85vw]`) | `288px` ≥768px, `240px` <768px, capped at 85vw | Always when open |
| Center horizontal padding | `px-3` (12px), `md:px-5` (20px), `lg:px-6` (24px); `pl-[7px]` override when `<aside>` present | Always |
| Case picker (`SelectBox`) | `w-full sm:w-[230px]`, menu `min-w-[260px]` | Composer controls row |
| Mobile grid | Single column `minmax(0, 1fr) !important`; mobile nav bar `mb-3 pb-2` | `<768px` |

---

## 4. Composer & Mode Bar

The hero banner is a single rounded container (`rounded-2xl border border-[#225b51]/60 p-5 shadow-xl`) with a gradient background and the composer inside:

1. **Writing area:** full-width `<textarea rows={2}>` (`min-h-[52px]`, `px-3 py-2.5`, `text-sm`), Enter submits, Shift+Enter inserts a newline.
2. **Bottom controls row (`mt-3`):**
   - Left: History toggle button (`h-9 px-2.5`, `aria-pressed={historyOpen}`) + case `SelectBox`.
   - Right: Live UI status label + Stream/Stop/Continue button (`h-9 px-3.5`).

```mermaid
stateDiagram-v2
    [*] --> Send: prompt.trim() && !isStreaming
    [*] --> Continue: !prompt.trim() && checkpoint.partialContent.trim()
    [*] --> Idle: no prompt, no checkpoint
    Send --> Stop: Submit → isStreaming
    Continue --> Stop: handleContinue → isStreaming
    Stop --> Send: done / abort → prompt present
    Stop --> Continue: Stop → checkpoint saved
    Stop --> Idle: done / abort → no checkpoint
```

The Live UI status label stays fixed; the Stream/Stop/Continue button changes with request state.

---

## 5. Animations & Reduced Motion

| Keyframe / Animation | Duration / Easing | Applied To | Source |
| :--- | :--- | :--- | :--- |
| `history-drawer-in` | `.3s ease-out`, `opacity 0→1`, `translateX(-16px)→0` | History `<aside>` when opening | `globals.css:1171-1180` |
| `history-drawer-out` | `.3s ease-in`, reverse | History `<aside>` when closing (`closeHistory` delays removal 300 ms) | `globals.css:1182-1191`, `openui-live-view.tsx:623-635` |
| `openui-btn-shimmer` | Sweep `translateX(-160% skewX(-12deg)) → 380%` | Stream button running state | `globals.css:1215-1222` |
| `openui-btn-progress` | Sweep `translateX(-130%) → 330%` | Stream button progress bar | `globals.css:1224-1231` |
| `WaveSpinner` | 4×4 rounded dot grid | Stream button, reasoning panels, per-agent colours/patterns | `src/components/ui/wave-spinner.tsx` |

`@media (prefers-reduced-motion: reduce)` disables the drawer/shimmer/progress animations and makes `closeHistory` immediate.

---

## 6. Theme Architecture

### 6.1 Library Token Synchronization

`globals.css:1240-1289` forces 21 `@openuidev/react-ui` CSS custom properties from `html[data-theme="light"]` and `html[data-theme="dark"]` (normally the library follows `data-openui-theme` or OS preference), each with `!important`:

`--openui-background`, `--openui-foreground`, `--openui-popover-background`, `--openui-sunk-light`, `--openui-sunk`, `--openui-sunk-deep`, `--openui-elevated-light`, `--openui-elevated`, `--openui-elevated-strong`, `--openui-highlight-subtle`, `--openui-highlight`, `--openui-highlight-strong`, `--openui-inverted-background`, `--openui-text-neutral-primary`, `--openui-text-neutral-secondary`, `--openui-text-neutral-tertiary`, `--openui-text-neutral-link`, `--openui-text-white`, `--openui-text-black`, `--openui-border-default`, `--openui-border-interactive`.

| Token | Light | Dark |
| :--- | :--- | :--- |
| `--openui-background` | `oklch(0.97 0 89.876)` | `oklch(0.145 0 0)` |
| `--openui-foreground` | `oklch(0.994 0 89.876)` | `oklch(0.205 0 0)` |
| `--openui-text-neutral-primary` | `oklch(0.097 0 0)` | `oklch(0.985 0 0)` |
| `--openui-border-default` | `oklch(0.097 0 0 / 0.06)` | `oklch(0.994 0 89.876 / 0.06)` |
| `--openui-border-interactive` | `oklch(0.097 0 0 / 0.12)` | `oklch(0.994 0 89.876 / 0.12)` |

### 6.2 Explicit Dark-Hex → Light Remaps

Because the workspace uses hard-coded dark Tailwind arbitrary classes, `globals.css` remaps them under `html[data-theme="light"]` using `[class~="..."]` selectors with `!important`:

| Group | Dark Class Examples | Light Value |
| :--- | :--- | :--- |
| Shell surfaces | `bg-[#080d12]`, `bg-[#11151b]` | `#f6f8fa` |
| Panels | `bg-[#0d141b]`, `bg-[#0b1218]`, `bg-[#060a0e]` | `#ffffff` (+ subtle shadow on OpenUI surfaces) |
| Active / hover surfaces | `bg-[#101820]`, `bg-[#131e26]`, `bg-[#14232e]`, `bg-[#111c24]` | `#edf2f4` / `#e8eef2` |
| Teal accent surfaces | `bg-[#0d2725]`, `bg-[#0e2620]`, `bg-[#091817]` | `#e5f4ef` / `#ecfdf5` |
| Amber / red surfaces | `bg-[#2c2111]`, `bg-[#1b150c]`, `bg-red-950/50` | `#fff3d9`, `#fffbeb`, `#fee2e2` |
| Composer gradient | `from-[#0a1c1b]` | `linear-gradient(90deg, #ecfdf5 0%, #f8fafc 52%, #fff7ed 100%)` |
| Borders | `border-[#1c2a33]`, `border-[#243642]`, `border-[#2a3f4c]`, `divide-[#152028]` | `#d8e1e5` / `#d8e2e8` |
| Primary text | `text-[#e3edef]`, `text-white` (non-emerald) | `#17252c` |
| Secondary text | `text-[#a8bcc3]`, `text-[#80969e]`, `text-[#81949a]` | `#334155` / `#526575` |
| Accent text | `text-[#75e4c7]`, `text-[#f0c77f]`, `text-red-300` | `#047857`, `#b45309`, `#b91c1c` |
| Button text | `[class*="bg-emerald-"][class~="text-white"]` | `#ffffff` (kept white) |

`globals.css:1` imports `@openuidev/react-ui/styles/index.css`; `tailwind.config.ts` content globs cover `src/app`, `src/components`, and `src/web` (not `src/lib`), so new utility classes must appear in scanned source files to be generated.

### 6.3 Generated-section theme choice

The OpenUI library also exposes `ThemeFrame` for a generated content section. It supports six fixed palettes (mint, ocean, sunrise, violet, rose, and slate) and compact, comfortable, or spacious density. The LLM can choose one when it helps the composition; it cannot emit arbitrary CSS or create unrestricted theme tokens. This section-level choice sits inside the app's global light/dark theme.
