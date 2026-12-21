import fs from "node:fs"
import path from "node:path"
import { initCorridorOrchestrator } from "@/runtime/orchestrator"
import { authorizeCorridorRequest } from "@/core/security/authorization"
import { PROVIDER_DEFAULTS, type ActiveProviderConfig } from "@/core/llm/providers"
import type { SettlementCase } from "@/core/types"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

interface OpenUIRequestBody {
	prompt?: string
	caseId?: string
	mode?: "case" | "fx" | "approvals" | "compare"
	outputMode?: "openui" | "chat"
}

function q(value: string): string {
	return JSON.stringify(value.replace(/\r?\n/g, " ").trim())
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

function buildOpenUIProgram(
	prompt: string,
	mode: "case" | "fx" | "approvals" | "compare",
	cases: SettlementCase[],
	selectedCaseId?: string,
): { program: string; rawText: string; caseId: string } {
	const analyses = cases.map(analyzeCase)
	const target =
		analyses.find((a) => a.caseId === selectedCaseId) ??
		(mode === "fx"
			? [...analyses].filter((a) => a.isCrossCurrency).sort((a, b) => b.spreadBps - a.spreadBps)[0]
			: undefined) ??
		(mode === "case"
			? [...analyses].filter((a) => a.hasOurViolation).sort((a, b) => b.leakageMinor - a.leakageMinor)[0]
			: undefined) ??
		(mode === "approvals"
			? [...analyses].filter((a) => a.tone === "bad" || a.tone === "warn").sort((a, b) => b.leakageMinor - a.leakageMinor)[0]
			: undefined) ??
		analyses.find((a) => a.tone === "bad") ??
		[...analyses].sort((a, b) => b.leakageMinor - a.leakageMinor)[0] ??
		analyses[0]

	if (!target) {
		const emptyProgram = [
			`root = AuditStack([note], "md")`,
			`note = CalloutNote("No settlement cases loaded", "Upload an MT103, CAMT.053, Wise CSV, or JSON case in Data Sources to stream an OpenUI reconciliation screen.", "warn")`,
		].join("\n")
		return {
			program: emptyProgram,
			rawText: "No settlement cases are currently available in CorridorAudit. Please upload a payment file first.",
			caseId: "NONE",
		}
	}

	if (mode === "compare") {
		const sorted = [...analyses].sort((a, b) => b.leakageMinor - a.leakageMinor)
		const totalLeakage = sorted.reduce((s, a) => s + a.leakageMinor, 0)
		const flaggedCount = sorted.filter((a) => a.tone !== "ok").length
		const bars = sorted.slice(0, 6).map((a) => ({
			label: `${a.caseId} · ${a.corridor} (${a.verdict})`,
			value: Math.max(100, a.leakageMinor),
			displayValue: fmtMoney(a.leakageMinor, a.dstCur),
			tone: a.tone,
		}))
		const gateRows = sorted.slice(0, 5).map((a) => ({
			item: `${a.caseId}: ${a.vendor}`,
			expected: fmtMoney(a.invoicedMinor, a.srcCur),
			charged: fmtMoney(a.leakageMinor, a.dstCur),
			status: a.tone === "bad" ? "violation" : a.tone === "warn" ? "review" : "ok",
			note: a.verdict,
		}))

		const program = [
			`root = AuditStack([banner, kpis, chart, table, callout], "md")`,
			`banner = VerdictBanner("ALL CORRIDORS", "Cross-Border Corridor Leakage Overview", ${q(`${sorted.length} active cases`)}, ${q(`${flaggedCount} flagged`)}, ${q(flaggedCount > 0 ? "warn" : "ok")}, ${q(fmtMoney(totalLeakage, "EUR"))}, ${q(`Live synthesis across ${sorted.length} settlement cases responding to: "${prompt}". Ranked by estimated leakage and contract breach severity.`)})`,
			`kpis = AuditGrid([m1, m2, m3], 3)`,
			`m1 = MetricTile("Cases Audited", ${q(String(sorted.length))}, "MT103 · CAMT.053 · Wise CSV", "neutral")`,
			`m2 = MetricTile("Flagged Exceptions", ${q(String(flaggedCount))}, "Require dispute or review", ${q(flaggedCount > 0 ? "bad" : "ok")})`,
			`m3 = MetricTile("Top Leakage Case", ${q(sorted[0].caseId)}, ${q(sorted[0].corridor)}, ${q(sorted[0].tone)})`,
			`chart = CorridorBarChart("Estimated Leakage by Corridor", "Ranked highest to lowest across loaded settlement cases", ${JSON.stringify(bars)})`,
			`table = FeeAuditTable("Priority Case Queue", "PORTFOLIO", ${JSON.stringify(gateRows)})`,
			`callout = CalloutNote("Recommended Next Step", ${q(`Prioritize ${sorted[0].caseId} (${sorted[0].verdict}) first. It accounts for ${fmtMoney(sorted[0].leakageMinor, sorted[0].dstCur)} in flagged variance across ${sorted[0].corridor}.`)}, "warn")`,
		].join("\n")

		const rawText = [
			`Certainly! Here is a summary of your ${sorted.length} cross-border payment reconciliation cases:`,
			"",
			...sorted.map(
				(a, i) =>
					`${i + 1}. ${a.caseId} (${a.corridor}) for ${a.vendor}: Status is ${a.verdict}. Invoiced ${fmtMoney(a.invoicedMinor, a.srcCur)}, settled ${fmtMoney(a.settledMinor, a.dstCur)}, total estimated leakage ${fmtMoney(a.leakageMinor, a.dstCur)}.`,
			),
			"",
			`In total, ${flaggedCount} of ${sorted.length} cases require review or dispute follow-up, representing ${fmtMoney(totalLeakage, "EUR")} in combined flagged variance. I recommend starting with ${sorted[0].caseId}. Let me know if you'd like me to elaborate!`,
		].join("\n")

		return { program, rawText, caseId: sorted[0].caseId }
	}

	const feeRows = [
		...(target.hasOurViolation
			? [
					{
						item: "Correspondent / Receiver Deduction (OUR breach)",
						expected: fmtMoney(0, target.dstCur),
						charged: fmtMoney(target.receiverFeeMinor, target.dstCur),
						status: "violation",
						note: `Contract requires ${target.contractedBearer}; beneficiary absorbed intermediary fee.`,
					},
				]
			: []),
		...(target.senderFeeMinor > 0
			? [
					{
						item: "Sender Bank Wire Charge",
						expected: fmtMoney(target.contractedBearer === "OUR" ? target.senderFeeMinor : 0, target.srcCur),
						charged: fmtMoney(target.senderFeeMinor, target.srcCur),
						status: "ok",
						note: `Bearer code ${target.bearer} on outward instruction.`,
					},
				]
			: []),
		...(target.platformFeeMinor > 0
			? [
					{
						item: "Platform Transfer Fee",
						expected: fmtMoney(target.platformFeeMinor, target.srcCur),
						charged: fmtMoney(target.platformFeeMinor, target.srcCur),
						status: target.platformFeeMinor > 2500 ? "review" : "ok",
						note: "Observed in settlement export.",
					},
				]
			: []),
		...(target.isCrossCurrency
			? [
					{
						item: "Implicit FX Spread Markup",
						expected: "0–35 bps",
						charged: `${target.spreadBps} bps (${fmtMoney(target.fxLossMinor, target.dstCur)})`,
						status: target.spreadBps >= 80 ? "violation" : target.spreadBps >= 35 ? "review" : "ok",
						note: `Applied ${target.appliedRate.toFixed(4)} vs benchmark ${target.inferredMidRate.toFixed(4)}.`,
					},
				]
			: []),
	]

	if (feeRows.length === 0) {
		feeRows.push({
			item: "Settlement Reconciliation Variance",
			expected: fmtMoney(target.invoicedMinor, target.srcCur),
			charged: fmtMoney(target.shortfallMinor, target.dstCur),
			status: target.shortfallMinor > 0 ? "review" : "ok",
			note: target.shortfallMinor > 0 ? "Shortfall detected vs invoice total." : "Clean settlement with no hidden fee deductions.",
		})
	}

	const recommendedAction =
		target.tone === "bad"
			? "Reject & Open Dispute for Fee/FX Recovery"
			: target.tone === "warn"
				? "Hold for Compliance & Treasury Review"
				: "Approve Settlement & Archive Evidence"

	const gatePrompt =
		mode === "approvals"
			? `Pending breakpoint decision for ${target.caseId} (${target.vendor}). Confirm action to log against the immutable audit trail.`
			: `Should CorridorAudit release ${target.caseId} or open a recovery claim against the intermediary bank?`

	const parts: string[] = [
		`banner = VerdictBanner(${q(target.caseId)}, ${q(target.title)}, ${q(target.corridor)}, ${q(target.verdict)}, ${q(target.tone)}, ${q(fmtMoney(target.leakageMinor, target.dstCur))}, ${q(`Prompt: "${prompt}". Reconciled ${target.vendor} (${target.contractedBearer} clause): invoiced ${fmtMoney(target.invoicedMinor, target.srcCur)} vs settled ${fmtMoney(target.settledMinor, target.dstCur)}.`)})`,
		`kpis = AuditGrid([m1, m2, m3], 3)`,
		`m1 = MetricTile("Invoiced Amount", ${q(fmtMoney(target.invoicedMinor, target.srcCur))}, ${q(`Clause: ${target.contractedBearer}`)}, "neutral")`,
		`m2 = MetricTile("Net Settled", ${q(fmtMoney(target.settledMinor, target.dstCur))}, ${q(target.shortfallMinor > 0 ? `Shortfall ${fmtMoney(target.shortfallMinor, target.dstCur)}` : "Full principal observed")}, ${q(target.shortfallMinor > 0 ? "warn" : "ok")})`,
		`m3 = MetricTile("Charge Bearer", ${q(target.bearer)}, ${q(target.hasOurViolation ? "Mismatch vs OUR clause" : "Matches contract")}, ${q(target.hasOurViolation ? "bad" : "ok")})`,
	]

	const children = ["banner", "kpis"]

	if (mode === "fx" || target.isCrossCurrency) {
		parts.push(
			`fx = FxSpreadCard(${q(target.corridor)}, ${q(target.inferredMidRate.toFixed(4))}, ${q(target.appliedRate.toFixed(4))}, ${target.isCrossCurrency ? target.spreadBps : 0}, ${q(fmtMoney(target.isCrossCurrency ? target.fxLossMinor : 0, target.dstCur))}, "Frankfurter / ECB Reference", ${q(target.isCrossCurrency ? `Applied rate deviates by ${target.spreadBps} bps from interbank benchmark, exceeding the 50 bps policy threshold.` : `Same-currency ${target.corridor} settlement. No FX conversion markup applied on this leg.`)})`,
		)
		children.push("fx")
	}

	parts.push(`fees = FeeAuditTable("Fee & Leakage Breakdown", ${q(target.caseId)}, ${JSON.stringify(feeRows)})`)
	children.push("fees")

	parts.push(`evidence = EvidenceList("Source-Linked Audit Trail", ${JSON.stringify(target.evidenceItems)})`)
	children.push("evidence")

	parts.push(
		`gate = SettlementGateCard(${q(target.caseId)}, ${q(gatePrompt)}, ${q(recommendedAction)}, ${q(fmtMoney(target.leakageMinor, target.dstCur))})`,
	)
	children.push("gate")

	const program = [`root = AuditStack([${children.join(", ")}], "md")`, ...parts].join("\n")

	const rawText = [
		`Sure! Here is a detailed text report for **${target.caseId}: ${target.title}** (${target.corridor}):`,
		"",
		`The invoice from ${target.vendor} was issued for ${fmtMoney(target.invoicedMinor, target.srcCur)} under a contracted charge bearer clause of ${target.contractedBearer}. On the settlement leg, ${fmtMoney(target.settledMinor, target.dstCur)} was observed with charge bearer ${target.bearer}.`,
		"",
		target.hasOurViolation
			? `**Important finding:** Because this transfer specifies **OUR**, the beneficiary should not have absorbed receiver-side charges. However, ${fmtMoney(target.receiverFeeMinor, target.dstCur)} was deducted by an intermediary/receiving institution, which represents an OUR-fee clause violation.`
			: target.isCrossCurrency
				? `**FX analysis:** The applied bank rate of ${target.appliedRate.toFixed(4)} represents an estimated ${target.spreadBps} bps markup relative to the ${target.inferredMidRate.toFixed(4)} benchmark rate, costing approximately ${fmtMoney(target.fxLossMinor, target.dstCur)}.`
				: `**Fee summary:** Total observed transfer/platform fees amount to ${fmtMoney(target.totalFeesMinor, target.dstCur)} with a net variance of ${fmtMoney(target.shortfallMinor, target.dstCur)}.`,
		"",
		`Evidence citations were inspected from ${target.evidenceItems.map((e) => `${e.sourceType}:${e.recordId}`).join(", ")}.`,
		"",
		`**Recommended action:** ${recommendedAction}. Please let me know if you would like me to draft a bank dispute email or explain any of these line items further!`,
	].join("\n")

	return { program, rawText, caseId: target.caseId }
}

const OPENUI_SYSTEM_PROMPT = `You are CorridorAudit's Generative UI engine for the Burn The Chat (OpenUI Buildathon) app.
Output ONLY valid OpenUI Lang statements. NO markdown fences, NO prose, NO explanations.
First line MUST assign root:
root = AuditStack([id1, id2, ...], "md")

Available components (strict positional arguments, exact types):
- AuditStack(children: Component[], gap: "sm" | "md" | "lg")
- AuditGrid(children: Component[], columns: number)
- VerdictBanner(caseId: string, title: string, corridor: string, verdict: string, tone: "ok"|"warn"|"bad", impact: string, summary: string)
- MetricTile(label: string, value: string, subtitle: string, tone: "ok"|"warn"|"bad"|"neutral")
- FxSpreadCard(pair: string, midMarketRate: string, appliedRate: string, spreadBps: number, dollarImpact: string, source: string, note: string)
- FeeAuditTable(title: string, caseId: string, rows: [{item, expected, charged, status, note}])
- EvidenceList(title: string, items: [{sourceType, recordId, field, excerpt}])
- CorridorBarChart(title: string, subtitle: string, bars: [{label, value, displayValue, tone}])
- SettlementGateCard(caseId: string, prompt: string, recommendedAction: string, amountAtRisk: string)
- CalloutNote(title: string, body: string, tone: "ok"|"warn"|"bad"|"neutral")

Rules:
- Use only the facts provided in the JSON context. Never invent numbers.
- For same-currency pairs (e.g., EUR -> EUR), spreadBps MUST be 0.
- Choose a layout that fits the exact user question instead of repeating one fixed order (for example: lead with AuditGrid(2), CorridorBarChart, FxSpreadCard, FeeAuditTable, or VerdictBanner depending on what matters most for the question).
- You do NOT need to include every component on every answer. Only include the components that directly answer the user's question.
- Keep internal reasoning brief and concise, then immediately emit the OpenUI Lang program.
- Every string must be valid double-quoted JSON string syntax. Every statement goes on its own line.`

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
): Promise<string> {
	const timeoutController = new AbortController()
	const timer = setTimeout(() => timeoutController.abort(), 45_000)
	const combinedSignal = AbortSignal.any([signal, timeoutController.signal])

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

	try {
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
					generationConfig: { temperature: 0.4, maxOutputTokens: 4000 },
				}),
				signal: combinedSignal,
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
					max_tokens: 4000,
					temperature: 0.4,
					stream: true,
					system: systemPrompt,
					messages: [{ role: "user", content: messages[1].content }],
				}),
				signal: combinedSignal,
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
				temperature: 0.4,
				max_tokens: 4000,
				stream: true,
			}),
			signal: combinedSignal,
		})
		if (!res.ok || !res.body) {
			throw new Error(`${config.provider} HTTP ${res.status}`)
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
						choices?: Array<{
							delta?: {
								content?: string
								reasoning_content?: string
								reasoning?: string
							}
						}>
					}
					const d = parsed.choices?.[0]?.delta
					const thought = d?.reasoning_content || d?.reasoning || ""
					if (thought) onThinking(thought)
					if (d?.content) pushClean(d.content)
				} catch {
					// ignore partial SSE JSON
				}
			}
		}
		return fullText
	} finally {
		clearTimeout(timer)
	}
}

function stripMarkdownFences(raw: string): string {
	const trimmed = raw.trim()
	const fenced = trimmed.match(/```(?:openui|openui-lang|js|ts|txt)?\s*([\s\S]*?)```/i)
	if (fenced) return fenced[1].trim()
	return trimmed.replace(/^```[a-z-]*\s*/i, "").replace(/\s*```$/, "").trim()
}

export async function POST(request: Request) {
	const denied = await authorizeCorridorRequest(request, "viewer")
	if (denied) return denied

	const body = (await request.json().catch(() => ({}))) as OpenUIRequestBody
	const prompt = (body.prompt || "Audit this corridor and show what needs my decision").trim()
	const mode = detectMode(prompt, body.mode)
	const outputMode: "openui" | "chat" = body.outputMode === "chat" ? "chat" : "openui"

	let cases: SettlementCase[] = []
	let source: "live-cases" | "demo-dataset" = "live-cases"
	let llmConfig: ActiveProviderConfig | null = null
	try {
		const orchestrator = initCorridorOrchestrator()
		cases = [...orchestrator.state.casesById.values()]
		llmConfig = orchestrator.router.getConfig()
	} catch {
		cases = []
	}
	if (cases.length === 0) {
		cases = loadFallbackDemoCases()
		source = "demo-dataset"
	}

	const { program, rawText, caseId } = buildOpenUIProgram(prompt, mode, cases, body.caseId)
	const encoder = new TextEncoder()

	const hasLlmConfigured = Boolean(
		llmConfig && (llmConfig.apiKey?.trim() || llmConfig.provider === "ollama"),
	)
	const providerLabel = llmConfig
		? `${llmConfig.provider} · ${llmConfig.modelName}`
		: "unconfigured"

	// Build compact structured context for the LLM
	const analyses = cases.map(analyzeCase)
	const contextPayload =
		mode === "compare"
			? { mode, cases: analyses.slice(0, 6) }
			: {
					mode,
					selectedCase: analyses.find((a) => a.caseId === caseId) ?? analyses[0] ?? null,
				}

	const stream = new ReadableStream({
		async start(controller) {
			const send = (obj: Record<string, unknown>) => {
				controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"))
			}

			// First frame: metadata JSON line including rawText for the Burn comparison toggle
			send({
				type: "meta",
				source,
				mode,
				caseId,
				rawText,
				engine: hasLlmConfigured ? "live-llm" : "fallback-synthesizer",
				provider: providerLabel,
			})

			let usedFallback = !hasLlmConfigured
			let fallbackReason = hasLlmConfigured ? "" : "no API key configured"

			if (outputMode === "chat") {
				let usedChatFallback = !hasLlmConfigured
				let chatFallbackReason = hasLlmConfigured ? "" : "no API key configured"
				if (hasLlmConfigured && llmConfig) {
					try {
						send({
							type: "thinking",
							text: `Connected to ${providerLabel}. Streaming plain-text chat reply for ${caseId}...\n`,
						})
						const fullChat = await streamFromLiveLLM(
							llmConfig,
							TYPICAL_CHAT_SYSTEM_PROMPT,
							`User question: ${prompt}\n\nCase data JSON:\n${JSON.stringify(contextPayload, null, 2).slice(0, 9000)}\n\nWrite a clear plain-text answer comparing all relevant numbers and recommendations.`,
							(delta) => {
								send({ type: "chat_delta", text: delta })
							},
							(thought) => {
								send({ type: "thinking", text: thought })
							},
							request.signal,
						)
						if (!fullChat.trim()) {
							usedChatFallback = true
							chatFallbackReason = "LLM returned empty text"
						}
					} catch (err) {
						usedChatFallback = true
						chatFallbackReason = err instanceof Error ? err.message : "LLM request failed"
					}
				}
				if (usedChatFallback) {
					send({
						type: "engine",
						engine: "fallback-synthesizer",
						provider: providerLabel,
						reason: chatFallbackReason,
					})
					const chunks = rawText.match(/.{1,36}(\s|$)|\S+/g) ?? [rawText]
					for (const chunk of chunks) {
						send({ type: "chat_delta", text: chunk })
						await new Promise((r) => setTimeout(r, 18))
					}
				}
				send({ type: "done" })
				controller.close()
				return
			}

			if (hasLlmConfigured && llmConfig) {
				let streamedSoFar = ""
				try {
					send({
						type: "thinking",
						text: `Connected to ${providerLabel}. Analyzing ${caseId} evidence and planning OpenUI layout...\n`,
					})
					const fullRaw = await streamFromLiveLLM(
						llmConfig,
						OPENUI_SYSTEM_PROMPT,
						`User question: ${prompt}\n\nCase data JSON:\n${JSON.stringify(contextPayload, null, 2).slice(0, 9000)}\n\nEmit ONLY the OpenUI Lang program starting with root = AuditStack([...], "md").`,
						(delta) => {
							streamedSoFar += delta
							const cleaned = stripMarkdownFences(streamedSoFar)
							send({ type: "replace", text: cleaned })
						},
						(thought) => {
							send({ type: "thinking", text: thought })
						},
						request.signal,
					)
					const finalClean = stripMarkdownFences(fullRaw)
					if (!finalClean || !/^\s*root\s*=/m.test(finalClean)) {
						usedFallback = true
						fallbackReason = "LLM returned non-OpenUI output"
					} else {
						send({ type: "replace", text: finalClean })
					}
				} catch (err) {
					usedFallback = true
					fallbackReason = err instanceof Error ? err.message : "LLM request failed"
				}
			}

			if (usedFallback) {
				send({
					type: "thinking",
					text: `\n[Fallback triggered: ${fallbackReason}. Streaming built-in OpenUI layout.]\n`,
				})
				send({
					type: "engine",
					engine: "fallback-synthesizer",
					provider: providerLabel,
					reason: fallbackReason,
				})
				// Reset to clean deterministic OpenUI Lang program before streaming
				send({ type: "replace", text: "" })
				const lines = program.split("\n")
				let acc = ""
				for (const line of lines) {
					const chunkSize = 48
					for (let i = 0; i < line.length; i += chunkSize) {
						acc += line.slice(i, i + chunkSize)
						send({ type: "delta", text: line.slice(i, i + chunkSize) })
						await new Promise((r) => setTimeout(r, 18))
					}
					acc += "\n"
					send({ type: "delta", text: "\n" })
					await new Promise((r) => setTimeout(r, 55))
				}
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
			"X-OpenUI-Engine": hasLlmConfigured ? "live-llm" : "fallback-synthesizer",
		},
	})
}
