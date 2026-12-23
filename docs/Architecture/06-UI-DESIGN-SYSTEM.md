# 06 — UI Design System (Implemented)

> **Source:** [`tailwind.config.ts`](../../tailwind.config.ts) · [`src/app/globals.css`](../../src/app/globals.css) · [`src/components/openui-live-view.tsx`](../../src/components/openui-live-view.tsx)
> **Also:** [`../openui/04-ui-layout-and-theming.md`](../openui/04-ui-layout-and-theming.md) · [`../developer/module-map.md`](../developer/module-map.md)

---

## 1. Design Tokens

The UI is styled with **Tailwind CSS** (`tailwind.config.ts`) over CSS custom properties defined in [`src/app/globals.css`](../../src/app/globals.css). There is no separate CSS-variable-only legacy sheet; the tokens are:

### 1.1 Tailwind semantic colors (shadcn-style)

`tailwind.config.ts` maps utility classes like `bg-background`, `text-foreground`, `border-border`, `bg-card`, `text-muted-foreground`, etc. to HSL CSS variables:

| Tailwind class | CSS variable | Notes |
|---|---|---|
| `bg-background` / `text-foreground` | `--background`, `--foreground` | light: `210 25% 98%` / `210 24% 12%`; dark override via `html[data-theme="dark"]` |
| `bg-card` / `text-card-foreground` | `--card`, `--card-foreground` | |
| `bg-primary` / `text-primary-foreground` | `--primary`, `--primary-foreground` | emerald accent (`166 72% 30%` light) |
| `bg-secondary`, `bg-muted`, `bg-accent`, `bg-destructive` (+ foreground variants) | `--secondary`, `--muted`, `--accent`, `--destructive` (+ `-foreground`) | |
| `border-border`, `border-input`, `ring-ring` | `--border`, `--input`, `--ring` | hairline borders |
| radius | `--radius` (`0.5rem`), with `md = calc(var(--radius) - 2px)`, `sm = calc(var(--radius) - 4px)` | |

### 1.2 `lp-*` palette (OpenUI Lang surface tokens)

`tailwind.config.ts` exposes `lp-bg`, `lp-elev`, `lp-panel`, `lp-solid`, `lp-inset`, `lp-ink`, `lp-soft`, `lp-muted`, `lp-faint`, `lp-line`, `lp-line-strong`, `lp-hover`, `lp-hover-line`, `lp-glow`, `lp-accent`, `lp-accent-soft`, `lp-accent-line`, `lp-cyan`, `lp-violet`, `lp-amber`, `lp-rose` (plus `-soft`/`-line` variants), backed by the `--lp-*` custom properties in `globals.css`. Animations: `lp-marquee`, `lp-orbit` (and `-reverse`), `lp-float`, `lp-pulse`, `lp-scan`, `lp-dash`, `lp-blink`, `lp-shimmer`, `lp-rise`.

### 1.3 `console-*` palette (terminal / runtime console)

`--console-bg`, `--console-panel`, `--console-panel-2`, `--console-inset`, `--console-line`, `--console-line-strong`, `--console-ink`, `--console-muted`, `--console-faint`, and accent/blue/violet/amber/rose/ok soft+line variants.

### 1.4 OpenUI light overrides

`globals.css` also defines `--openui-*` variables with `!important` overrides for the light theme (OpenUI Lang component theme tokens).

### 1.5 Theme switching

The default (`:root`) is the dark workbench; `html[data-theme="light"]` overrides dark surfaces for light mode. Tailwind `darkMode: ["class"]` is configured, and `globals.css` contains `html[data-theme="dark"]` / `html[data-theme="light"]` variable blocks.

## 2. Shell Layout & Geometry

Workbench frame geometry (implemented in the workspace components):

| Element | Geometry |
|---|---|
| Outer frame | 16px left/right/bottom padding; 8px top |
| Sticky header | `sticky top-0` (History panel top edge aligned) |
| Composer / push panel | `py-4`, inner `pt-2 pb-4` |
| When an aside is open | `has-[aside]:pl-[7px]` compensates the frame inset |
| History panel | inline push panel (not overlay/portal), rounded corners, internal list scrolling |
| Breakpoints / modals | centered overlay with backdrop |

Full geometry spec: [`../openui/04-ui-layout-and-theming.md`](../openui/04-ui-layout-and-theming.md).

## 3. Component Specifications

- **Case selector** (`SelectBox`): rounded-square custom dropdown with `framer-motion` spring animation, staggered options, click-outside/`Esc` dismissal.
- **WaveSpinner**: 4×4 rounded spinner with per-agent colors/patterns (Stream button, reasoning panels).
- **Terminal / runtime console**: bottom drawer with an Action Log tab; `console-*` palette tokens.
- **OpenUI Lang component library** (`src/lib/openui-corridor.tsx`): 106 spec components in 12 groups, combining 86 unique upstream general/chat components with 20 app-specific components (`src/lib/openui-library-spec.json`). These cover charts, forms, images, thumbnails, banners, connected flows, infographics, settlement actions, and six controlled ThemeFrame palettes. The model chooses components to fit the request and available information; ThemeFrame does not allow arbitrary CSS.
- **OpenUI Live view** (`src/components/openui-live-view.tsx`): a single Live UI surface, sticky composer, History push panel with archive/rename/delete, Stop/Continue checkpoints, SSR-safe `sessionStorage` persistence, dark/light parity.

## 4. Terminal CLI Companion

`src/components/workbench-terminal.tsx` renders the bottom terminal & Mozaik runtime console drawer (including the Action Log tab). CLI entry: `npm run cli` → `node dist/cli.js` (built via `esbuild-build.mjs`).

See [`../openui/04-ui-layout-and-theming.md`](../openui/04-ui-layout-and-theming.md) for the complete layout figure and theming map.
