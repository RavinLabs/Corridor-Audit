# 08 — `@mozaik-ai/core@6.0.0` SDK Usage & `mozaik-examples` (Implemented)

> **Verified:** against the installed `@mozaik-ai/core@6.0.0` package and the actual imports in this repository.
> **Primary Reference Repo:** `learning/mozaik-examples` (github.com/jigjoy-ai/mozaik-examples)

---

## 1. Exact Package Decision

| Package | Status | Use in This Repo |
|---|---|---|
| `@mozaik-ai/core@6.0.0` | **Primary runtime + agent layer** (runtime, agent, tool, interception, inference runner APIs) | Used in `src/runtime/**`, `src/core/llm/providers.ts`, and tool/agent definitions |
| `@mozaik-ai/core@5.x` | Deprecated | **NO** — not used |
| `@jigjoy/mozaik-agent`, `@jigjoy/mozaik-network`, `@jigjoy/mozaik-rule-engine` | Experimental | **NO** — not used |
| `@mozaik-ai/cloud-sdk` | Companion cloud SDK (not required for the local app) | Optional, not imported by `src/` |

`package.json` pins `@mozaik-ai/core` at `^6.0.0`; `next.config.mjs` marks it as a server external package.

## 2. Mozaik APIs Actually Used in `src/`

Extracted from the real `import ... from "@mozaik-ai/core"` statements across `src/`:

| API | Used by | Purpose |
|---|---|---|
| `defineRuntime`, `RuntimeState`, `SemanticEvent` | `src/runtime/corridor-runtime.ts` | runtime bootstrap, shared state base, event types |
| `Agent`, `createAgent` | `src/runtime/agents/corridor-agents.ts` | agent creation with capabilities, instruction, tools, handlers |
| `Tool` (type) | `src/runtime/tools/*`, `src/runtime/tools/instrument.ts` | deterministic tool contract (name, description, parameters, invoke) |
| `createHuman` | `src/runtime/interception/*` | human-in-the-loop operator participants for breakpoint decisions |
| `SituationSpecification`, `SituationContext`, `SituationHandler` | `src/runtime/agents/corridor-agents.ts` | declarative triggers (`case.queued`, `subagents.delegated`, `specialist.ready`, `specialist.rerun`, `function_call`) |
| `InterceptionHandler`, `ExecutableTransition` | `src/runtime/interception/settlement-gate.ts` | interruptible harness gate (approve/reject/stop) |
| `FunctionCallItem`, `FunctionCallOutputItem` | `src/runtime/interception/*` | tool-call transitions and human override outputs |
| `ModelContext`, `DeveloperMessageItem`, `ModelMessageItem` | `src/runtime/agents/corridor-agents.ts`, `src/core/llm/providers.ts` | model context construction for inference requests |
| `InferenceInput`, `InferenceOutput`, `InferenceRunner` | `src/core/llm/providers.ts` | runner interface implemented by `DynamicEndpointRouter` |
| Endpoint classes: `OpenAIChatCompletions`, `OpenAIResponses`, `GeminiGenerateContent`, `AnthropicMessages` | `src/core/llm/providers.ts` | provider-specific inference endpoints |
| `Endpoint` | `src/core/llm/providers.ts` | endpoint abstraction with `infer`/`stream` |
| `supportedModels`, `ACTIVE_MODEL_SLOT` handling | `src/core/llm/providers.ts` | dynamic model slot registration (`corridor-active-model`) |
| `runLoop` | `src/runtime/agents/corridor-agents.ts` (via `../corridor-runtime`) | agent run loop driver (model, maxOutputTokens, streaming, tools, stop support) |

## 3. `mozaik-examples` Cheat Sheet

The reference repo demonstrates the same primitives with runnable examples. Mapping used by this codebase:

| Concern | This repo | `mozaik-examples` |
|---|---|---|
| Runtime + shared state | `src/runtime/corridor-runtime.ts` | `defineRuntime` / `RuntimeState` examples |
| Agents + tools | `src/runtime/agents/corridor-agents.ts`, `src/runtime/tools/*` | `createAgent` + `Tool` examples |
| Situation triggers | `SituationSpecification` handlers in `corridor-agents.ts` | `SituationHandler` examples |
| Interception / breakpoints | `src/runtime/interception/settlement-gate.ts` | `InterceptionHandler` examples |
| Streaming inference | `DynamicEndpointRouter` (`stream`) | `InferenceRunner` stream examples |
| Model slot management | `ACTIVE_MODEL_SLOT = "corridor-active-model"` | `supportedModels` slot examples |

## 4. Deprecated / Unstable Packages (Do Not Use)

- `@mozaik-ai/core@5.x` — superseded by 6.x.
- `@jigjoy/mozaik-agent`, `@jigjoy/mozaik-network`, `@jigjoy/mozaik-rule-engine` — experimental early packages.

## 5. Source References

| File | Mozaik API usage |
|---|---|
| [`src/runtime/corridor-runtime.ts`](../../src/runtime/corridor-runtime.ts) | `defineRuntime`, `RuntimeState`, `SemanticEvent`, `runLoop` |
| [`src/runtime/agents/corridor-agents.ts`](../../src/runtime/agents/corridor-agents.ts) | `Agent`, `createAgent`, `SituationSpecification`, `SituationContext`, `SituationHandler`, `Tool`, `DeveloperMessageItem`, `ModelContext`, `runLoop` |
| [`src/runtime/interception/settlement-gate.ts`](../../src/runtime/interception/settlement-gate.ts) | `InterceptionHandler`, `ExecutableTransition`, `createHuman`, `FunctionCallItem`, `FunctionCallOutputItem` |
| [`src/runtime/agents/trajectory-observer.ts`](../../src/runtime/agents/trajectory-observer.ts) | event bus participation, `SemanticEvent` |
| [`src/core/llm/providers.ts`](../../src/core/llm/providers.ts) | `Endpoint`, `InferenceInput`, `InferenceOutput`, `InferenceRunner`, endpoint classes, `supportedModels` |
| [`src/runtime/tools/*`](../../src/runtime/tools/) | `Tool` type + tool implementations |
