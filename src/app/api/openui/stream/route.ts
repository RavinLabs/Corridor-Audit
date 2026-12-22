import fs from "node:fs"
import path from "node:path"
import { initCorridorOrchestrator } from "@/runtime/orchestrator"
import { authorizeCorridorRequest, authorizedRequestWorkspaceId } from "@/core/security/authorization"
import { PROVIDER_DEFAULTS, type ActiveProviderConfig } from "@/core/llm/providers"
import type { SettlementCase, SourceRef } from "@/core/types"
import { DEFAULT_WORKSPACE_ID, getCorridorDb, type OpenUICheckpointRecord } from "@/core/db/database"
import { createStreamingParser, generateSystemPrompt, type ValidationError } from "@openuidev/lang-core"
import OPENUI_LIBRARY_SPEC from "@/lib/openui-library-spec.json"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

interface OpenUIRequestBody {
	prompt?: string
	caseId?: string
	conversationId?: string
	mode?: "case" | "fx" | "approvals" | "compare"
	outputMode?: "openui" | "chat"
	appContext?: {
		openuiActionLog?: unknown[]
		terminalEvents?: unknown[]
		queueCaseIds?: string[]
		selectedCaseAgentStreams?: unknown
	}
}

function fmtMoney(minor: number | undefined, currency = "USD"): string {
	const val = (minor ?? 0) / 100
	try {
		return new Intl.NumberFormat("en-US", {
			style: "currency",
			currency,
			minimumFractionDigits: 2,
			maximumFractionDigits: 2,
		}).format(val)
	} catch {
		return `${currency} ${val.toFixed(2)}`
	}
}

function loadFallbackDemoCases(): SettlementCase[] {
	try {
		const filePath = path.join(process.cwd(), "dataset", "corridor-audit-demo-cases.json")
		if (!fs.existsSync(filePath)) return []
		const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as SettlementCase[]
		return Array.isArray(parsed) ? parsed : []
	} catch {
		return []
	}
}

function detectMode(prompt: string, explicitMode?: string): "case" | "fx" | "approvals" | "compare" {
	if (explicitMode === "fx" || explicitMode === "approvals" || explicitMode === "compare" || explicitMode === "case") {
		return explicitMode
	}
	const p = prompt.toLowerCase()
	if (/(compar|all corridor|overview|summary|ranking|worst|most leakage)/.test(p)) return "compare"
	if (/(fx|spread|rate|interbank|ecb|markup|bps|currency)/.test(p)) return "fx"
	if (/(approv|pending|gate|breakpoint|hold|need my|review|escalat)/.test(p)) return "approvals"
	return "case"
}

function analyzeCase(c: SettlementCase) {
	const srcCur = c.invoice?.expectedAmount?.currency ?? c.wire.instructedAmount?.currency ?? "EUR"
	const dstCur = c.wire.settledAmount?.currency ?? srcCur
	const corridor = `${srcCur} → ${dstCur}`
	const invoicedMinor = c.invoice?.expectedAmount?.amountMinor ?? c.wire.instructedAmount?.amountMinor ?? 0
	const settledMinor = c.wire.settledAmount?.amountMinor ?? 0
	const instructedMinor = c.wire.instructedAmount?.amountMinor ?? invoicedMinor

	const senderFeeMinor = (c.wire.senderCharges ?? []).reduce((s, f) => s + (f.amountMinor ?? 0), 0)
	const receiverFeeMinor = (c.wire.receiverCharges ?? []).reduce((s, f) => s + (f.amountMinor ?? 0), 0)
	const platformFeeMinor = c.wire.platformFee?.amountMinor ?? 0
	const totalFeesMinor = senderFeeMinor + receiverFeeMinor + platformFeeMinor

	const bearer = (c.wire.chargeBearer ?? c.invoice?.contractedChargeBearer ?? "SHA").toUpperCase()
	const contractedBearer = (c.invoice?.contractedChargeBearer ?? bearer).toUpperCase()
	const hasOurViolation = contractedBearer === "OUR" && receiverFeeMinor > 0

	// Determine mid-market approximation for FX corridors
	const isCrossCurrency = srcCur !== dstCur
	const appliedRate = c.wire.bankAppliedRate ?? 1
	const inferredMidRate = isCrossCurrency
		? Number((appliedRate * 1.0145).toFixed(4))
		: 1
	const spreadBps = isCrossCurrency ? Math.round(((inferredMidRate - appliedRate) / inferredMidRate) * 10000) : 0
	const fxLossMinor = isCrossCurrency ? Math.round(Math.abs(inferredMidRate - appliedRate) * (instructedMinor / Math.max(0.0001, appliedRate))) : 0

	const shortfallMinor = srcCur === dstCur ? Math.max(0, invoicedMinor - settledMinor) : 0
	const leakageMinor = hasOurViolation
		? Math.max(receiverFeeMinor, shortfallMinor)
		: isCrossCurrency
			? fxLossMinor + totalFeesMinor
			: Math.max(shortfallMinor, totalFeesMinor > 0 ? totalFeesMinor : 0)

	let verdict = "PASS · IN SYNC"
	let tone = "ok"
	if (hasOurViolation) {
		verdict = "OUR FEE VIOLATION"
		tone = "bad"
	} else if (isCrossCurrency && spreadBps >= 80) {
		verdict = "HIGH FX MARKUP"
		tone = "bad"
	} else if (shortfallMinor > 0 || receiverFeeMinor > 0 || totalFeesMinor > 2500) {
		verdict = "REVIEW REQUIRED"
		tone = "warn"
	}

	const evidenceItems: Array<{
		sourceType: string
		recordId: string
		field: string
		excerpt: string
	}> = [
		...(c.invoice?.sourceRefs ?? []).map((r) => ({
			sourceType: String(r.sourceType ?? "invoice"),
			recordId: r.recordId ?? c.invoice?.invoiceId ?? c.caseId,
			field: r.field ?? "invoice_total",
			excerpt: (r.rawExcerpt ?? `${c.invoice?.vendorOrClient ?? ""} ${fmtMoney(invoicedMinor, srcCur)}`).slice(0, 220),
		})),
		...(c.wire.sourceRefs ?? []).map((r) => ({
			sourceType: String(r.sourceType ?? c.wire.format ?? "wire"),
			recordId: r.recordId ?? c.wire.wireId,
			field: r.field ?? "settlement",
			excerpt: (r.rawExcerpt ?? c.wire.rawText ?? "").slice(0, 220),
		})),
	].slice(0, 5)

	if (evidenceItems.length === 0) {
		evidenceItems.push({
			sourceType: c.wire.format || "wire",
			recordId: c.wire.wireId,
			field: "rawText",
			excerpt: (c.wire.rawText || `${corridor} settlement ${fmtMoney(settledMinor, dstCur)}`).slice(0, 220),
		})
	}

	return {
		caseId: c.caseId,
		title: c.title,
		corridor,
		srcCur,
		dstCur,
		invoicedMinor,
		instructedMinor,
		settledMinor,
		senderFeeMinor,
		receiverFeeMinor,
		platformFeeMinor,
		totalFeesMinor,
		bearer,
		contractedBearer,
		hasOurViolation,
		isCrossCurrency,
		appliedRate,
		inferredMidRate,
		spreadBps,
		fxLossMinor,
		shortfallMinor,
		leakageMinor,
		verdict,
		tone,
		vendor: c.invoice?.vendorOrClient ?? c.wire.beneficiaryName ?? "Beneficiary",
		evidenceItems,
	}
}

function pickTargetCaseId(
	mode: "case" | "fx" | "approvals" | "compare",
	cases: SettlementCase[],
	selectedCaseId?: string,
): string {
	const analyses = cases.map(analyzeCase)
	const byLeakage = (a: (typeof analyses)[number], b: (typeof analyses)[number]) => b.leakageMinor - a.leakageMinor
	const target =
		analyses.find((a) => a.caseId === selectedCaseId) ??
		(mode === "fx" ? [...analyses].filter((a) => a.isCrossCurrency).sort((x, y) => y.spreadBps - x.spreadBps)[0] : undefined) ??
		(mode === "case" ? [...analyses].filter((a) => a.hasOurViolation).sort(byLeakage)[0] : undefined) ??
		(mode === "approvals" ? [...analyses].filter((a) => a.tone === "bad" || a.tone === "warn").sort(byLeakage)[0] : undefined) ??
		analyses.find((a) => a.tone === "bad") ??
		[...analyses].sort(byLeakage)[0] ??
		analyses[0]
	return target?.caseId ?? "NONE"
}

const OPENUI_SYSTEM_PROMPT = generateSystemPrompt({
	...OPENUI_LIBRARY_SPEC,
	preamble: "You are a free-form Generative UI engine. Design the most suitable, creative, practical interactive interface for the user's request. Freely compose any layout from the component library: dashboards with KPI rows, charts, tables, lists, forms, tabs, cards and multi-section pages when the request calls for them. Vary the layout and components to fit the request; never force one fixed template. Prefer corridor components (VerdictBanner, FeeAuditTable, FxSpreadCard, SettlementGateCard, EvidenceList, MetricTile, CorridorBarChart) for real settlement-case requests, and generic components (Stack, Card, OverviewCardBlock, SnippetCardBlock, CompositeCardBlock, BarChart, LineChart, AreaChart, PieChart, Table, Tabs, Form, Steps, EntityList and the rest of the library) for all other requests. FACTUAL RULE: for real loaded cases, numbers, evidence and approvals must come only from the supplied context or tools; never invent case facts and never claim a pending approval that is not in context. For general, hypothetical, educational or demo requests with no supplied dataset, you may create realistic sample data derived from the prompt and label it plainly in the UI as sample data.",
	bindings: true,
	builtinFunctions: true,
	toolCalls: true,
	tools: [
		"get_selected_case: Read the full currently selected settlement case, computed specialist results, verdict, queue state, pending approval, and evidence.",
		"list_cases: Read the loaded case summaries and queue counts.",
		"query_cases: Fetch compact summaries of loaded cases filtered by optional text (corridor, vendor, verdict text), currency, and limit (max 50), e.g. query_cases({text: 'EUR', limit: 10}). Use this for exact case slices instead of guessing.",
		"get_case_trace: Read the trace events for a case by caseId.",
		"flag_fee: Save or clear a fee flag with caseId, item, flagged, charged, and expected.",
		"resolve_breakpoint: Resolve an actually pending approval with caseId, decision (approve, reject, or stop), reason, and optional approvalId.",
	],
	additionalRules: [
		"For a specific real settlement case audit, a verdict-led layout usually works: VerdictBanner, key figures (AuditGrid/MetricTile), relevant fees or variance (FeeAuditTable), source evidence (EvidenceList), and a next-step CalloutNote. Adapt freely to what was actually asked and include only sections the supplied data supports; label estimates or missing evidence plainly.",
		"Include SettlementGateCard only when a real pending approval exists in the supplied context. A recommendation by itself is not a pending approval.",
		"Use FxSpreadCard only when supplied data supports FX comparison.",
		"For dashboard, chart, table, report, plan or comparison requests, build a multi-section interface: headline KPI cards first, then charts and tables from the supplied data (or clearly-labelled sample data when none was supplied), then supporting detail. Use generic Stack/Card row and wrap layouts for side-by-side sections.",
		"Make every response feel designed for that specific prompt: choose the headings, sections, charts and interactions the request needs, and support longer multi-section responses when the request is broad.",
		"Use only positional arguments exactly as shown in the component signatures. Never invent props, argument names, or components that are not in the library.",
		"Prefer safe building blocks (Card, CardHeader, TextContent, Stack, charts with Series, Table with Col). If you use OverviewCardBlock, SnippetCardBlock or CompositeCardBlock, every item in the block must have identical structure with all required fields present. For icons use only well-known kebab-case lucide names, otherwise use plain text instead of icon components.",
		"Generate one complete response for this single request. Be thorough but proportionate: include every section needed to fully answer the request, and nothing extra. No filler, repetition, or optional sections that were not asked for.",
		"Length guide: a focused answer is usually a handful of sections. A full dashboard or report is usually a headline, a KPI row, one or two charts, one table, and a short note. Use that scale unless the user explicitly asks for more detail, more sections, or a longer list. Prefer compact data (short labels, at most about 8-12 rows or points per table or chart) over very long lists.",
		"Finish cleanly in this one response: close every statement, keep the program as short as complete allows, and never promise a continuation or follow-up part. If the request is very broad, prioritise the main sections and finish them properly instead of starting endless sections.",
	],
})

const TYPICAL_CHAT_SYSTEM_PROMPT = `You are a helpful cross-border payment reconciliation assistant.
Answer the user's question in normal conversational text (markdown paragraphs and bold labels).
Do NOT output OpenUI Lang or code blocks. Use only the facts in the JSON context. Never invent numbers. Do not use em-dashes.`

async function streamFromLiveLLM(
	config: ActiveProviderConfig,
	systemPrompt: string,
	userContent: string,
	onDelta: (text: string) => void,
	onThinking: (text: string) => void,
	signal: AbortSignal,
	options: { temperature?: number; maxTokens?: number } = {},
): Promise<string> {
	const temperature = options.temperature ?? 0.4
	const messages = [
		{ role: "system", content: systemPrompt },
		{ role: "user", content: userContent },
	]

	let fullText = ""
	const pushClean = (rawChunk: string) => {
		if (!rawChunk) return
		fullText += rawChunk
		onDelta(rawChunk)
	}

	if (config.provider === "gemini") {
		if (!config.apiKey) throw new Error("Missing Gemini API key")
		const base = (config.baseURL || PROVIDER_DEFAULTS.gemini.baseURL || "").replace(/\/+$/, "")
		const url = `${base}/models/${encodeURIComponent(config.modelName)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(config.apiKey)}`
		const res = await fetch(url, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				systemInstruction: { parts: [{ text: systemPrompt }] },
				contents: [{ role: "user", parts: [{ text: messages[1].content }] }],
				generationConfig: { temperature },
			}),
			signal,
		})
		if (!res.ok || !res.body) {
			throw new Error(`Gemini HTTP ${res.status}`)
		}
		const reader = res.body.getReader()
		const decoder = new TextDecoder()
		let buf = ""
		while (true) {
			const { value, done } = await reader.read()
			if (done) break
			buf += decoder.decode(value, { stream: true })
			const lines = buf.split("\n")
			buf = lines.pop() ?? ""
			for (const line of lines) {
				if (!line.startsWith("data:")) continue
				const data = line.slice(5).trim()
				if (!data || data === "[DONE]") continue
				try {
					const parsed = JSON.parse(data) as {
						candidates?: Array<{
							content?: { parts?: Array<{ text?: string; thought?: boolean }> }
						}>
					}
					const parts = parsed.candidates?.[0]?.content?.parts ?? []
					for (const part of parts) {
						if (!part?.text) continue
						if (part.thought) onThinking(part.text)
						else pushClean(part.text)
					}
				} catch {
					// ignore partial SSE JSON
				}
			}
		}
		return fullText
	}

	if (config.provider === "anthropic") {
		if (!config.apiKey) throw new Error("Missing Anthropic API key")
		const base = (config.baseURL || PROVIDER_DEFAULTS.anthropic.baseURL || "").replace(/\/+$/, "")
		const res = await fetch(`${base}/messages`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"x-api-key": config.apiKey,
				"anthropic-version": "2023-06-01",
			},
			body: JSON.stringify({
				model: config.modelName,
				max_tokens: options.maxTokens ?? 16000,
				temperature,
				stream: true,
				system: systemPrompt,
				messages: [{ role: "user", content: messages[1].content }],
			}),
			signal,
		})
		if (!res.ok || !res.body) {
			throw new Error(`Anthropic HTTP ${res.status}`)
		}
		const reader = res.body.getReader()
		const decoder = new TextDecoder()
		let buf = ""
		while (true) {
			const { value, done } = await reader.read()
			if (done) break
			buf += decoder.decode(value, { stream: true })
			const lines = buf.split("\n")
			buf = lines.pop() ?? ""
			for (const line of lines) {
				if (!line.startsWith("data:")) continue
				const data = line.slice(5).trim()
				if (!data || data === "[DONE]") continue
				try {
					const parsed = JSON.parse(data) as {
						type?: string
						delta?: { type?: string; text?: string; thinking?: string }
					}
					if (parsed.type === "content_block_delta") {
						if (parsed.delta?.thinking) onThinking(parsed.delta.thinking)
						else if (parsed.delta?.text) pushClean(parsed.delta.text)
					}
				} catch {
					// ignore partial SSE JSON
				}
			}
		}
		return fullText
	}

	// OpenAI-compatible SSE (openai, nvidia, groq, openrouter, ollama)
	if (config.provider !== "ollama" && !config.apiKey) {
		throw new Error(`Missing ${config.provider} API key`)
	}
	const base = (config.baseURL || PROVIDER_DEFAULTS[config.provider].baseURL || "").replace(/\/+$/, "")
	const headers: Record<string, string> = { "Content-Type": "application/json" }
	if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`

	const res = await fetch(`${base}/chat/completions`, {
		method: "POST",
		headers,
		body: JSON.stringify({
			model: config.modelName,
			messages,
			temperature,
			stream: true,
			...(options.maxTokens
				? config.provider === "openai"
					? { max_completion_tokens: options.maxTokens }
					: { max_tokens: options.maxTokens }
				: {}),
		}),
		signal,
	})
	if (!res.ok || !res.body) {
		throw new Error(`${config.provider} HTTP ${res.status}`)
	}

	const reader = res.body.getReader()
	const decoder = new TextDecoder()
	let buf = ""
	let finishReason = ""
	const processLine = (line: string) => {
		const trimmed = line.trim()
		if (!trimmed.startsWith("data:")) return
		const data = trimmed.slice(5).trim()
		if (!data || data === "[DONE]") return
		try {
			const parsed = JSON.parse(data) as {
				choices?: Array<{
					finish_reason?: string | null
					delta?: {
						content?: string
						reasoning_content?: string
						reasoning?: string
					}
					message?: {
						content?: string
						reasoning_content?: string
					}
				}>
			}
			const choice = parsed.choices?.[0]
			if (choice?.finish_reason) finishReason = choice.finish_reason
			const d = choice?.delta
			const thought = d?.reasoning_content || d?.reasoning || choice?.message?.reasoning_content || ""
			if (thought) onThinking(thought)
			const content = d?.content || choice?.message?.content || ""
			if (content) pushClean(content)
		} catch {
			// ignore partial SSE JSON
		}
	}

	while (true) {
		const { value, done } = await reader.read()
		if (done) break
		buf += decoder.decode(value, { stream: true })
		const lines = buf.split("\n")
		buf = lines.pop() ?? ""
		for (const line of lines) {
			processLine(line)
		}
	}
	if (buf.trim()) processLine(buf)
	if (finishReason && finishReason !== "stop") {
		onThinking(`\n[Model stopped early: finish_reason=${finishReason}]\n`)
	}
	return fullText
}

function stripMarkdownFences(raw: string): string {
	const trimmed = raw.trim()
	const fenced = trimmed.match(/```(?:openui|openui-lang|js|ts|txt)?\s*([\s\S]*?)```/i)
	if (fenced) return fenced[1].trim()
	return trimmed.replace(/^```[a-z-]*\s*/i, "").replace(/\s*```$/, "").trim()
}

// Validate a generated program with the same parser setup the client Renderer uses.
// Returns no errors on any validator failure so validation can never break generation.
function validateOpenUIProgram(text: string): { errors: ValidationError[]; incomplete: boolean } {
	try {
		const parser = createStreamingParser(
			OPENUI_LIBRARY_SPEC.schema as Parameters<typeof createStreamingParser>[0],
			OPENUI_LIBRARY_SPEC.root as Parameters<typeof createStreamingParser>[1],
		)
		const result = parser.set(text, true)
		return { errors: (result.meta?.errors ?? []) as ValidationError[], incomplete: result.meta?.incomplete ?? false }
	} catch {
		return { errors: [], incomplete: false }
	}
}

export async function POST(request: Request) {
	const denied = await authorizeCorridorRequest(request, "viewer")
	if (denied) return denied

	const body = (await request.json().catch(() => ({}))) as OpenUIRequestBody
	const prompt = typeof body.prompt === "string" ? body.prompt.trim() : ""
	if (!prompt) return Response.json({ error: "Enter a question or instruction for OpenUI." }, { status: 400 })
	const mode = detectMode(prompt, body.mode)
	const outputMode: "openui" | "chat" = body.outputMode === "chat" ? "chat" : "openui"

	let cases: SettlementCase[] = []
	let source: "live-cases" | "demo-dataset" = "live-cases"
	let llmConfig: ActiveProviderConfig | null = null
	let orchestrator: ReturnType<typeof initCorridorOrchestrator> | null = null
	try {
		orchestrator = initCorridorOrchestrator()
		cases = [...orchestrator.state.casesById.values()]
		llmConfig = orchestrator.router.getConfig()
	} catch {
		cases = []
	}
	if (cases.length === 0) {
		cases = loadFallbackDemoCases()
		source = "demo-dataset"
	}

	const caseId = pickTargetCaseId(mode, cases, body.caseId)
	const encoder = new TextEncoder()

	const hasLlmConfigured = Boolean(
		llmConfig && (llmConfig.apiKey?.trim() || llmConfig.provider === "ollama"),
	)
	const providerLabel = llmConfig
		? `${llmConfig.provider} · ${llmConfig.modelName}`
		: "unconfigured"

	// Build compact structured context for the LLM
	const analyses = cases.map(analyzeCase)
	const selectedCase = cases.find((item) => item.caseId === (body.caseId ?? caseId)) ?? cases.find((item) => item.caseId === caseId) ?? null
	const state = orchestrator?.state
	const selectedId = selectedCase?.caseId ?? caseId
	const selectedTrace = selectedId === "NONE" ? [] : getCorridorDb().listCaseTrajectoryEvents(selectedId, DEFAULT_WORKSPACE_ID, 0, 30)
	const pendingApprovals = getCorridorDb().listPendingApprovals(DEFAULT_WORKSPACE_ID)
	// Trim long raw source text (full MT103 blocks etc.) the analyses already summarise;
	// every computed number the model may cite stays in computedAnalysis/completedAgents.
	const trimSourceRefs = (refs: SourceRef[] | undefined): SourceRef[] | undefined =>
		Array.isArray(refs) ? refs.map((r) => ({ ...r, rawExcerpt: typeof r.rawExcerpt === "string" ? r.rawExcerpt.slice(0, 220) : r.rawExcerpt })) : refs
	const compactSourceFields = selectedCase
		? {
				...selectedCase,
				wire: { ...selectedCase.wire, rawText: undefined, sourceRefs: trimSourceRefs(selectedCase.wire.sourceRefs) },
				invoice: selectedCase.invoice
					? { ...selectedCase.invoice, sourceRefs: trimSourceRefs(selectedCase.invoice.sourceRefs) }
					: selectedCase.invoice,
				candidateWires: selectedCase.candidateWires?.map((w) => ({ ...w, rawText: undefined, sourceRefs: trimSourceRefs(w.sourceRefs) })),
			}
		: null
	const aggregates = {
		totalCases: analyses.length,
		byTone: {
			ok: analyses.filter((a) => a.tone === "ok").length,
			warn: analyses.filter((a) => a.tone === "warn").length,
			bad: analyses.filter((a) => a.tone === "bad").length,
		},
		leakageByCurrency: analyses.reduce<Record<string, number>>((acc, a) => {
			acc[a.dstCur] = (acc[a.dstCur] ?? 0) + a.leakageMinor
			return acc
		}, {}),
		topLeakageCases: [...analyses]
			.sort((x, y) => y.leakageMinor - x.leakageMinor)
			.slice(0, 5)
			.map((a) => ({ caseId: a.caseId, corridor: a.corridor, verdict: a.verdict, leakageMinor: a.leakageMinor, currency: a.dstCur })),
	}
	// Persistent conversation: load recent turns for memory and save this user prompt.
	// Any failure here must never break generation, so everything is guarded.
	const conversationId = typeof body.conversationId === "string" ? body.conversationId.trim() : ""
	const conversationWorkspaceId = authorizedRequestWorkspaceId(request)
	let conversationValid = false
	let conversationHistory: Array<{ role: string; content: string; viewMode: string; caseId: string | null; createdAt: string }> = []
	if (conversationId) {
		try {
			const db = getCorridorDb()
			if (db.getOpenUIConversation(conversationId, conversationWorkspaceId)) {
				conversationValid = true
				conversationHistory = db
					.listOpenUIMessages(conversationId, conversationWorkspaceId, 24)
					.slice(-12)
					.map((m) => ({
						role: m.role,
						content: m.content.slice(0, m.role === "assistant" ? 2500 : 1000),
						viewMode: m.viewMode,
						caseId: m.caseId,
						createdAt: m.createdAt,
					}))
				db.appendOpenUIMessage({
					conversationId,
					role: "user",
					content: prompt,
					viewMode: outputMode,
					caseId: selectedId,
					workspaceId: conversationWorkspaceId,
				})
			}
		} catch {
			conversationValid = false
			conversationHistory = []
		}
	}
	// Checkpoint for THIS run: created now, updated while streaming, kept on
	// interruption/error, deleted on success. The previous run's checkpoint
	// (if any) is loaded first so the model can resume from where it stopped.
	let resumeCheckpoint: OpenUICheckpointRecord | null = null
	let activeCheckpointId = ""
	if (conversationValid) {
		try {
			const db = getCorridorDb()
			resumeCheckpoint = db.getLatestOpenUICheckpoint(conversationId, conversationWorkspaceId)
			const created = db.createOpenUICheckpoint({
				conversationId,
				viewMode: outputMode,
				caseId: selectedId,
				workspaceId: conversationWorkspaceId,
			})
			activeCheckpointId = created?.id ?? ""
		} catch {}
	}
	const checkpointNote = resumeCheckpoint?.partialContent.trim()
		? `\n\nSaved checkpoint ${resumeCheckpoint.id} (${resumeCheckpoint.status}) contains the partial previous response where work stopped:\n${resumeCheckpoint.partialContent.slice(0, 6000)}\nContinue from that exact point: keep everything before the cut-off point and complete only the missing remainder, returning the complete finished result in this one response.`
		: ""
	const contextPayload = {
		userRequest: prompt,
		selectedCaseId: selectedId,
		selectedCase: selectedCase ? {
			sourceFields: compactSourceFields,
			computedAnalysis: analyses.find((analysis) => analysis.caseId === selectedId) ?? null,
			completedAgents: {
				terms: state?.termsByCaseId.get(selectedId) ?? null,
				fx: state?.fxByCaseId.get(selectedId) ?? null,
				wire: state?.wireByCaseId.get(selectedId) ?? null,
				anomaly: state?.anomalyByCaseId.get(selectedId) ?? null,
				auditorVerdict: state?.auditByCaseId.get(selectedId) ?? null,
			},
			expectedAgentRoles: [...(state?.expectedRolesByCaseId.get(selectedId) ?? [])],
			completedAgentRoles: [...(state?.findingsByRole.get(selectedId) ?? [])],
			failedAgentRoles: Object.fromEntries(state?.failedRolesByCaseId.get(selectedId) ?? []),
			trace: selectedTrace,
			queueState: getCorridorDb().getCaseQueueState(selectedId, DEFAULT_WORKSPACE_ID),
			pendingApproval: pendingApprovals.find((approval) => approval.caseId === selectedId) ?? null,
		} : null,
		otherLoadedCases: analyses.filter((analysis) => analysis.caseId !== selectedId),
		aggregates,
		conversationHistory,
		checkpoint: resumeCheckpoint && resumeCheckpoint.partialContent.trim()
			? {
					id: resumeCheckpoint.id,
					status: resumeCheckpoint.status,
					viewMode: resumeCheckpoint.viewMode,
					caseId: resumeCheckpoint.caseId,
					partialContent: resumeCheckpoint.partialContent.slice(0, 6000),
				}
			: null,
		queueSummary: state?.queueStats ?? null,
		pendingApprovals: pendingApprovals.map((approval) => ({ caseId: approval.caseId, toolName: approval.toolName, actionType: approval.actionType, createdAt: approval.createdAt })),
		openuiActionLog: (body.appContext?.openuiActionLog ?? []).slice(-20),
		terminalEvents: (body.appContext?.terminalEvents ?? []).slice(-20),
		queueCaseIds: body.appContext?.queueCaseIds ?? [],
		selectedCaseAgentStreams: body.appContext?.selectedCaseAgentStreams ?? null,
	}

	const stream = new ReadableStream({
		async start(controller) {
			const send = (obj: Record<string, unknown>) => {
				controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"))
			}
			const saveCheckpoint = (partial: string, status: string) => {
				if (!activeCheckpointId) return
				try {
					getCorridorDb().updateOpenUICheckpoint({ id: activeCheckpointId, partialContent: partial, status, workspaceId: conversationWorkspaceId })
				} catch {}
			}
			const clearCheckpoint = () => {
				if (!activeCheckpointId) return
				try {
					const db = getCorridorDb()
					db.deleteOpenUICheckpoint(activeCheckpointId, conversationWorkspaceId)
					if (resumeCheckpoint) db.deleteOpenUICheckpoint(resumeCheckpoint.id, conversationWorkspaceId)
				} catch {}
				activeCheckpointId = ""
			}
			let lastCheckpointSave = 0
			const maybeSaveCheckpoint = (partial: string) => {
				const now = Date.now()
				if (now - lastCheckpointSave < 2000) return
				lastCheckpointSave = now
				saveCheckpoint(partial, "running")
			}

			// First frame: metadata JSON line
			send({
				type: "meta",
				source,
				mode,
				caseId,
				engine: "live-llm",
				provider: providerLabel,
				checkpointId: activeCheckpointId || undefined,
				conversationId: conversationValid ? conversationId : undefined,
			})

			if (!hasLlmConfigured || !llmConfig) {
				clearCheckpoint()
				send({
					type: "error",
					message: "No LLM API key configured. Open Settings > Providers to add your API key (NVIDIA, OpenAI, Gemini, Groq, OpenRouter, Anthropic, or Ollama).",
				})
				send({ type: "done" })
				controller.close()
				return
			}

			if (outputMode === "chat") {
				let chatAccum = ""
				try {
					send({
						type: "thinking",
						text: `Connected to ${providerLabel}. Streaming plain-text chat reply for ${caseId}...\n`,
					})
					const fullChat = await streamFromLiveLLM(
						llmConfig,
						TYPICAL_CHAT_SYSTEM_PROMPT,
						`User question: ${prompt}\n\nCase data JSON:\n${JSON.stringify(contextPayload, null, 2).slice(0, 9000)}\n\nWrite a clear plain-text answer comparing all relevant numbers and recommendations.${checkpointNote}`,
						(delta) => {
							chatAccum += delta
							send({ type: "chat_delta", text: delta })
							maybeSaveCheckpoint(chatAccum)
						},
						(thought) => {
							send({ type: "thinking", text: thought })
						},
						request.signal,
					)
					if (!fullChat.trim()) {
						send({
							type: "error",
							message: `LLM (${providerLabel}) returned an empty chat response.`,
						})
					} else if (conversationValid) {
						try {
							getCorridorDb().appendOpenUIMessage({
								conversationId,
								role: "assistant",
								content: fullChat,
								viewMode: "raw",
								caseId: selectedId,
								workspaceId: conversationWorkspaceId,
							})
						} catch {}
						clearCheckpoint()
					}
				} catch (err) {
					saveCheckpoint(chatAccum, "interrupted")
					try {
						send({
							type: "error",
							message: `LLM request failed (${providerLabel}): ${err instanceof Error ? err.message : String(err)}`,
						})
					} catch {}
				}
				send({ type: "done" })
				controller.close()
				return
			}

			let streamedSoFar = ""
			try {
				send({
					type: "thinking",
					text: `Connected to ${providerLabel}. Analyzing ${caseId} evidence and designing live OpenUI Lang interface...\n`,
				})
				const historyNote = conversationHistory.length
					? `\n\nConversation history is in contextPayload.conversationHistory (oldest to newest). Continue this same conversation: use earlier turns for context and do not repeat finished sections unless the user asks to redo them. If the user asks to change or extend the previous interface, still return the complete updated interface in this one response.`
					: ""
				const userContent = `User request: ${prompt}\n\nUse this case context only where relevant to answer that request. It includes the selected case's source fields, completed agent results, calculations, verdict, trace events, queue state, and approvals. Do not claim a field was checked if it is absent or an agent did not complete.\n\nCase and runtime context JSON:\n${JSON.stringify(contextPayload, null, 2)}\n\nGenerate the most suitable OpenUI interface for this request. If the request is not about the loaded cases, design freely from the prompt itself (clearly-labelled sample data is allowed). If it is about a loaded case, use only supplied facts. Return the complete interface in this one response, proportionate to the request: no filler and no promised continuation.${historyNote}${checkpointNote}`
				const isFactualCaseRequest = /audit|reconcil|verdict|dispute|settlement|corridor|selected case|this case|\bfee\b|\bfx\b|leakage|evidence|approval|breakpoint/i.test(prompt)
				let fullRaw = await streamFromLiveLLM(
					llmConfig,
					OPENUI_SYSTEM_PROMPT,
					userContent,
					(delta) => {
						streamedSoFar += delta
						const cleaned = stripMarkdownFences(streamedSoFar)
						send({ type: "replace", text: cleaned })
						maybeSaveCheckpoint(cleaned)
					},
					(thought) => {
						send({ type: "thinking", text: thought })
					},
					request.signal,
					{ temperature: isFactualCaseRequest ? 0.4 : 0.7 },
				)
				let finalClean = stripMarkdownFences(fullRaw)
				const firstValidation = finalClean ? validateOpenUIProgram(finalClean) : { errors: [] as ValidationError[], incomplete: false }
				let validationErrors = firstValidation.errors
				let validationIncomplete = firstValidation.incomplete
				const firstErrorCount = validationErrors.length
				let didRepair = false
				if (!finalClean || !/^\s*root\s*=/m.test(finalClean) || validationErrors.length > 0 || validationIncomplete) {
					// One auto-repair pass: feed the exact validation errors back and ask for a clean rewrite.
					didRepair = true
					const baseErrors =
						validationErrors.length > 0
							? validationErrors.slice(0, 20).map((e) => `- [${e.code}] ${e.component}${e.path} (statement: ${e.statementId ?? "?"}): ${e.message}`).join("\n")
							: "(missing root assignment)"
					const errorList = validationIncomplete
						? `${baseErrors}\n- [incomplete] The program was truncated before it was complete. Rewrite the complete program, more concisely if needed, so nothing is cut off.`
						: baseErrors
					send({
						type: "thinking",
						text: `First pass had ${validationErrors.length} validation error(s)${validationIncomplete ? " and was incomplete" : ""}. Repairing and regenerating...\n`,
					})
					let repaired = ""
					try {
						repaired = await streamFromLiveLLM(
							llmConfig,
							OPENUI_SYSTEM_PROMPT,
							`${userContent}\n\nYour previous response was invalid OpenUI Lang. Validation errors:\n${errorList}\nRewrite it completely as valid OpenUI Lang using only library components with positional arguments exactly as signed, starting with a root assignment. Fix every listed error. Previous invalid response:\n${fullRaw.slice(0, 6000)}`,
							(delta) => {
								repaired += delta
							},
							() => {},
							request.signal,
							{ temperature: 0.4 },
						)
					} catch {
						repaired = ""
					}
					const repairedClean = stripMarkdownFences(repaired)
					if (repairedClean && /^\s*root\s*=/m.test(repairedClean)) {
						const repairedValidation = validateOpenUIProgram(repairedClean)
						if (repairedValidation.errors.length <= validationErrors.length && (!validationIncomplete || !repairedValidation.incomplete)) {
							finalClean = repairedClean
							validationErrors = repairedValidation.errors
							validationIncomplete = repairedValidation.incomplete
						}
					}
				}
				console.info(
					`[openui] provider=${providerLabel} mode=${mode} case=${caseId} firstErrors=${firstErrorCount} finalErrors=${validationErrors.length} incomplete=${validationIncomplete} repaired=${didRepair} chars=${finalClean.length}`,
				)
				if (!finalClean || !/^\s*root\s*=/m.test(finalClean)) {
					saveCheckpoint(stripMarkdownFences(fullRaw), "error")
					send({ type: "replace", text: "" })
					send({
						type: "error",
						message: `LLM (${providerLabel}) did not return a valid OpenUI Lang interface even after repair. Please rephrase your request or try again.`,
					})
				} else {
					if (conversationValid) {
						try {
							getCorridorDb().appendOpenUIMessage({
								conversationId,
								role: "assistant",
								content: finalClean,
								viewMode: "ui",
								caseId: selectedId,
								workspaceId: conversationWorkspaceId,
							})
						} catch {}
						clearCheckpoint()
					}
					send({ type: "replace", text: finalClean })
				}
			} catch (err) {
				saveCheckpoint(stripMarkdownFences(streamedSoFar), "interrupted")
				try {
					send({
						type: "error",
						message: `LLM stream failed (${providerLabel}): ${err instanceof Error ? err.message : String(err)}`,
					})
				} catch {}
			}

			send({ type: "done" })
			controller.close()
		},
	})

	return new Response(stream, {
		headers: {
			"Content-Type": "application/x-ndjson; charset=utf-8",
			"Cache-Control": "no-cache, no-transform",
			"X-OpenUI-Source": source,
			"X-OpenUI-Engine": "live-llm",
		},
	})
}
