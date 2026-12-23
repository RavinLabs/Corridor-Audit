# OpenUI Lang Component Library Reference

**Implementation:** [src/lib/openui-corridor.tsx](../../src/lib/openui-corridor.tsx)

**Generated inventory and schemas:** [src/lib/openui-library-spec.json](../../src/lib/openui-library-spec.json)

**Runtime:** @openuidev/lang-core@1.3.1, @openuidev/react-lang@1.3.1, @openuidev/react-ui@0.20.7, and zod/v4

## Scope and Counts

The generated library has **106 model-callable components in 12 groups**. It combines **86 unique upstream components** from OpenUI's general and chat model libraries with **20 CorridorAudit-specific components**. The count is for the component vocabulary registered in this app; it is not a count of every standalone React export or primitive in the upstream packages.

The library is created with `createLibrary`, with `Stack` as its root. The definitions used to generate the spec are also registered for the React Lang renderer. The API builds the LLM system prompt and streaming parser from the generated spec, so prompt instructions, parser validation, and rendered components share the same registered vocabulary.

`Card` is registered once as a merged component. It keeps the general card layout props and supports the chat library's source strip. This resolves the duplicate name while retaining both behaviors.

Regenerate the committed inventory with `npm run openui:spec`. The JSON artifact is the exact source for component signatures, descriptions, group membership, and validation schemas.

## Complete Component Inventory

| Group | Count | Registered component names |
| :--- | ---: | :--- |
| Layout | 10 | Stack, Tabs, TabItem, Accordion, AccordionItem, Steps, StepsItem, Carousel, Separator, Modal |
| Content | 11 | Card, CardHeader, TextContent, MarkDownRenderer, Callout, TextCallout, Image, ImageBlock, ImageGallery, CodeBlock, InlineHeader |
| Tables | 3 | Table, Col, EditableTable |
| Charts (2D) | 6 | BarChart, LineChart, AreaChart, RadarChart, HorizontalBarChart, Series |
| Charts (1D) | 4 | PieChart, RadialChart, SingleStackedBarChart, Slice |
| Charts (Scatter) | 3 | ScatterChart, ScatterSeries, Point |
| Forms | 19 | Form, FormControl, Label, Input, TextArea, Select, SelectItem, DatePicker, Slider, CheckBoxGroup, CheckBoxItem, RadioGroup, RadioItem, SwitchGroup, SwitchItem, Chips, ChipItem, OptionCards, OptionCard |
| Buttons | 3 | Button, Buttons, IconButton |
| Data Display | 6 | TagBlock, Tag, Icon, EntityList, ListBlock, ListItem |
| Cards | 17 | SnippetCardBlock, SnippetCardItem, OverviewCardBlock, OverviewCardItem, ContextCardBlock, ContextCardItem, CompositeCardBlock, CompositeCardItem, VisualCardBlock, VisualCardItem, Text, BoldText, IconText, ImageText, ImageTextLarge, MetricIndicatorInline, MetricIndicatorWithStrikethrough |
| Conversation blocks | 4 | FollowUpBlock, FollowUpItem, SectionBlock, SectionItem |
| Settlement and visual components | 20 | AuditStack, AuditGrid, VerdictBanner, MetricTile, FxSpreadCard, FeeAuditTable, EvidenceList, CorridorBarChart, SettlementGateCard, CalloutNote, Sparkline, ProgressBar, Heatmap, Gauge, VisualPlaceholder, Thumbnail, Banner, FlowDiagram, Infographic, ThemeFrame |
| **Total** | **106** | **86 upstream + 20 app-specific** |

## CorridorAudit Components

| Component | Purpose and use |
| :--- | :--- |
| AuditStack | Vertical layout for nested generated components. |
| AuditGrid | Responsive grid for KPI tiles or related cards. |
| VerdictBanner | Settlement-case verdict summary; case and verdict actions open the case inspector. Use only with a real case and supplied verdict data. |
| MetricTile | Compact label, value, and subtitle for one metric. |
| FxSpreadCard | Mid-market versus applied FX rate, spread, impact, and source. Values must come from supplied case data or calculations. |
| FeeAuditTable | Expected-versus-charged fee rows; Flag controls dispatch the supported fee-flag action. |
| EvidenceList | Source-linked citations; selecting an item opens its case evidence preview or Raw Data Vault entry. |
| CorridorBarChart | Ranked comparison of supplied corridor or case figures. |
| SettlementGateCard | Approval action card wired to breakpoint resolution when a pending breakpoint exists. |
| CalloutNote | Short rationale, warning, or next step. |
| Sparkline | Compact trend view from numeric values. |
| ProgressBar | Value against a stated maximum, such as budget or completion. |
| Heatmap | Cell grid for supplied activity or intensity values. |
| Gauge | Single value against a stated maximum. |
| VisualPlaceholder | Decorative visual tile when no real image asset is available; it is not a substitute for factual evidence. |
| Thumbnail | Accessible compact preview of an existing image; requires a real image URL and alt text. |
| Banner | General notice or feature highlight, optionally with a real image. Use VerdictBanner for settlement-case verdicts. |
| FlowDiagram | Connected or branching process, dependency, or decision path built from uniquely identified nodes and edges. |
| Infographic | Compact summary with an optional takeaway, up to six metrics, and up to four explanatory sections. Use only supported values and details. |
| ThemeFrame | Wraps a section in one of six fixed palettes and one of three spacing densities. It does not accept arbitrary CSS. |

The JSON spec contains the exact positional signatures and accepted enum values for these components. In particular, FlowDiagram uses stage and optional lane values to position nodes and edges that refer to node IDs. Use Steps for a simple ordered checklist.

## Images, Banners, Flows, Infographics, and Themes

- **Images and thumbnails:** The upstream library includes Image, ImageBlock, ImageGallery, ImageText, ImageTextLarge, and image-led card components. The app adds Thumbnail and optional-image Banner. Use a URL supplied by the app or clearly relevant to the request; never invent an image URL. If there is no asset, use VisualPlaceholder or a text/card layout.
- **Banners:** Banner is for general notices and feature highlights. VerdictBanner is for real CorridorAudit case verdicts. Callout and TextCallout serve shorter status messages.
- **Flows:** FlowDiagram represents connected or branching steps, systems, dependencies, and decisions. Steps is better for a simple linear checklist.
- **Infographics:** Infographic arranges supported facts into a compact headline, takeaway, metrics, and sections. Omit unsupported values.
- **Themes:** ThemeFrame supports mint, ocean, sunrise, violet, rose, and slate palettes, with compact, comfortable, or spacious density. It applies the controlled OpenUI token treatment; arbitrary CSS or unlimited theme generation is not exposed.

The prompt tells the model to choose components when they improve the answer, even when the user does not name a component. It also tells the model not to use components randomly, not to force every request into a dashboard, and not to use every component at once. For real cases and supplied datasets, values and evidence must come from the supplied context, derived calculations, or available tools. Hypothetical or demo data must be labelled as sample data.

## Supported Actions

| Action | Emitting component | Host behavior |
| :--- | :--- | :--- |
| open_review | VerdictBanner | Opens the CaseInspectorModal for the case. |
| open_evidence | EvidenceList | Opens a case evidence preview or navigates to the Raw Data Vault. |
| flag_fee | FeeAuditTable | Posts the flag to `/api/openui/fee-flags` and updates the session's flagged count and action log. |
| resolve_breakpoint | SettlementGateCard | Calls `/api/breakpoints/{caseId}/resolve` when a pending durable breakpoint exists; otherwise records the action in the session log. |

Available OpenUI tools include get_selected_case, list_cases, query_cases, get_case_trace, flag_fee, and resolve_breakpoint. Tool calls return application data or perform the explicit supported action; they do not enable arbitrary database or shell access.

## Spec, Prompt, Parser, and Renderer

1. `src/lib/openui-corridor.tsx` registers the merged upstream and app components, with `Stack` as root.
2. `npm run openui:spec` serializes `corridorOpenUILibrary.toSpec()` to `src/lib/openui-library-spec.json`.
3. `POST /api/openui/stream` passes the generated spec to `generateSystemPrompt` and validates output with `createStreamingParser(spec.schema, spec.root)`.
4. The client renders the validated OpenUI Lang program using the same `corridorOpenUILibrary` definitions.
5. The smoke gate compares generated and committed specs to detect drift before validating fixture programs.

An invalid final program receives one bounded repair pass. If it remains invalid, the API reports an error instead of showing an unrelated or hardcoded layout.

## Verification Coverage

`npm run openui:smoke` performs a spec-drift check, validates four programs, and verifies that one intentionally invalid program is rejected. The valid fixtures cover a generic dashboard, a settlement case, small visualizations, and the combination of Banner, Thumbnail, FlowDiagram, Infographic, ThemeFrame, and conversation blocks. The smoke gate also verifies that all 86 unique upstream names and all 20 app-specific names are registered.

`npm run openui:smoke -- --live` adds three prompts against the running app: a general dashboard, a selected-case audit, and a banner/thumbnail composition using supplied local assets. It checks stream errors, valid OpenUI Lang, and expected components for the relevant prompts. Live checks require a configured LLM provider and a running server.

See [06-operations-and-testing.md](./06-operations-and-testing.md) for commands, fixture details, and operator steps.
