# 04 — Universal Multi-Provider LLM Specification (Implemented)

> **Design Goal:** Zero lock-in. Any judge can run the app with whatever API key they already have — via `.env` **or** directly inside the Web UI. Provider defaults and overrides are resolved in [`src/core/llm/providers.ts`](../../src/core/llm/providers.ts).

---

## 1. Supported Providers (7 Live Providers)

`DynamicEndpointRouter` (`implements InferenceRunner`) maps each `ProviderId` to the right `@mozaik-ai/core` `Endpoint` class.

| Provider ID | Default Model | Endpoint Class | Base URL / SDK | Env Var for Key |
|---|---|---|---|---|
| `nvidia` | `nvidia/nemotron-3.5-super-vl-120b-a12b` | `OpenAIChatCompletions` | `https://integrate.api.nvidia.com/v1` | `NVIDIA_API_KEY` |
| `openai` | `gpt-6.2-sol` | `OpenAIResponses` | `https://api.openai.com/v1` | `OPENAI_API_KEY` |
| `gemini` | `gemini-2.5-flash` | `GeminiGenerateContent` | `https://generativelanguage.googleapis.com/v1beta` | `GEMINI_API_KEY` |
| `anthropic` | `claude-sonnet-5-5` | `AnthropicMessages` | `https://api.anthropic.com/v1` | `ANTHROPIC_API_KEY` |
| `groq` | `llama-3.3-70b-versatile` | `OpenAIChatCompletions` | `https://api.groq.com/openai/v1` | `GROQ_API_KEY` |
| `openrouter` | `meta-llama/llama-3.3-70b-instruct:free` | `OpenAIChatCompletions` | `https://openrouter.ai/api/v1` | `OPENROUTER_API_KEY` |
| `ollama` | `llama4:scout` | `OpenAIChatCompletions` | `http://localhost:11434/v1` | none (local service) |

Model/key resolution order per provider: `LLM_API_KEY` → `LLM_MODEL` → `{PROVIDER}_MODEL` → Ollama `OLLAMA_MODEL` → default from `PROVIDER_DEFAULTS`. Universal overrides `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL` apply when set.

### Auto-Detection Order (Zero-Friction Judge UX)

When `LLM_PROVIDER` is not set, the router auto-detects the first configured key in this order (from `resolveInitialProviderConfig`):

`NVIDIA_API_KEY` → `OPENAI_API_KEY` → `GEMINI_API_KEY` → `ANTHROPIC_API_KEY` → `GROQ_API_KEY` → `OPENROUTER_API_KEY`; falls back to `nvidia`. Ollama needs no key (uses `ollama-local`).

### Model Discovery (`POST /api/settings/models`)

`discoverModelsForProvider()` probes the provider's model-list endpoint with a 12-second timeout:
- OpenAI-compatible (`nvidia`, `groq`, `openrouter`, `openai`): `GET {baseURL}/models` with `Authorization: Bearer <key>`.
- Gemini: `GET {baseURL}/models` with `x-goog-api-key`.
- Anthropic: `GET {baseURL}/models` with `x-api-key` + `anthropic-version: 2023-06-01`.
- Ollama: uses its native tags endpoint (`{baseURL without /v1}/api/tags`).

The discovered list is stored in the router (`setDiscoveredModels`) and surfaced via `POST /api/settings/provider` updates.

---

## 2. Router Reliability: Retries, Timeouts, Cooldown, Concurrency

All in `DynamicEndpointRouter` ([`src/core/llm/providers.ts`](../../src/core/llm/providers.ts)):

| Behavior | Value |
|---|---|
| Max concurrent inference | Semaphore, default **3** (`constructor(initialConfig, maxConcurrent = 3)`); env `MAX_CONCURRENT_LLM_CALLS` also bounds runtime LLM calls |
| Max inference attempts | **4** (`MAX_LLM_ATTEMPTS`) |
| Default request timeout | **90 000 ms** (`DEFAULT_LLM_REQUEST_TIMEOUT_MS`); override with `LLM_REQUEST_TIMEOUT_MS` (must be ≥ 1000) |
| Retryable errors | HTTP `429/500/502/503/504`, rate limit, timeout, `ECONNRESET`, `ETIMEDOUT` (regex `isRetryableError`) |
| Backoff | `retryDelayMs`: rate-limit → honor `Retry-After`/`try again in` (capped 25 s) else exponential (`3s * 2^attempt` capped 20 s) |
| OpenAI rate-limit cooldown | `applyRateLimitCooldown` extends `nextOpenAIRequestAt` (env `OPENAI_MIN_REQUEST_INTERVAL_MS`, default 6100 ms) for OpenAI only |
| Reasoning effort | `reasoningEffort: "high"` is tried first per provider/model; on "unsupported" errors the model is added to `defaultReasoningEffortModels` and retried without it |
| Default max output tokens | 4096 (`requestWithReasoningEffort`) |

### Error Classification (`classifyProviderError`)

| Kind | Trigger | Retry-After |
|---|---|---|
| `provider_config` | missing/invalid API key, `401/403/404`, model not found | 0 (fail the run) |
| `rate_limit` | `429/5xx`, quota, overloaded, timeout | parsed from `Retry-After`/`try again in`, else 30 s (capped 300 s) |
| `other` | anything else | 0 |

Provider failures classified as `rate_limit` or `provider_config` **pause the affected case run** (with retry-after and checkpoint) instead of failing it — see [01-SYSTEM-ARCHITECTURE.md](01-SYSTEM-ARCHITECTURE.md).

### Readiness Probes

- `testConnection()` — minimal inference probe ("Reply with exactly: OK") returning `{ ok, message, latencyMs }`.
- `probeReadiness()` — shared readiness pulse used to auto-resume paused `rate_limit` cases.
- The active model slot is `ACTIVE_MODEL_SLOT = "corridor-active-model"` (see [`src/core/llm/providers.ts`](../../src/core/llm/providers.ts)).

---

## 3. In-App UI Provider Switcher

Provider, model, API key, display label, and base URL can be updated at runtime via `POST /api/settings/provider` (owner), live model discovery via `POST /api/settings/models`, and a connectivity probe via `POST /api/settings/test`. The router state is held in the `DynamicEndpointRouter` instance registered under the `ACTIVE_MODEL_SLOT`; keys entered in the UI stay in memory for that run — they are never written to disk.

Full endpoint contracts: [`../developer/api-reference.md`](../developer/api-reference.md) · OpenUI provider settings: [`../openui/05-developer-api-reference.md`](../openui/05-developer-api-reference.md).
