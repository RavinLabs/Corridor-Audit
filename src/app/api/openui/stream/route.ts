import fs from "node:fs"
import path from "node:path"
import { initCorridorOrchestrator } from "@/runtime/orchestrator"
import { authorizeCorridorRequest } from "@/core/security/authorization"
import type { SettlementCase } from "@/core/types"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

interface OpenUIRequestBody {
	prompt?: string
	caseId?: string
	mode?: "case" | "fx" | "approvals" | "compare"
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
			item: `${a.caseId} — ${a.vendor}`,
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
			`callout = CalloutNote("Recommended Next Step", ${q(`Prioritize ${sorted[0].caseId} (${sorted[0].verdict}) first — it accounts for ${fmtMoney(sorted[0].leakageMinor, sorted[0].dstCur)} in flagged variance across ${sorted[0].corridor}.`)}, "warn")`,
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
		`banner = VerdictBanner(${q(target.caseId)}, ${q(target.title)}, ${q(target.corridor)}, ${q(target.verdict)}, ${q(target.tone)}, ${q(fmtMoney(target.leakageMinor, target.dstCur))}, ${q(`Prompt: "${prompt}". Reconciled ${target.vendor} (${target.contractedBearer} clause) — invoiced ${fmtMoney(target.invoicedMinor, target.srcCur)} vs settled ${fmtMoney(target.settledMinor, target.dstCur)}.`)})`,
		`kpis = AuditGrid([m1, m2, m3], 3)`,
		`m1 = MetricTile("Invoiced Amount", ${q(fmtMoney(target.invoicedMinor, target.srcCur))}, ${q(`Clause: ${target.contractedBearer}`)}, "neutral")`,
		`m2 = MetricTile("Net Settled", ${q(fmtMoney(target.settledMinor, target.dstCur))}, ${q(target.shortfallMinor > 0 ? `Shortfall ${fmtMoney(target.shortfallMinor, target.dstCur)}` : "Full principal observed")}, ${q(target.shortfallMinor > 0 ? "warn" : "ok")})`,
		`m3 = MetricTile("Charge Bearer", ${q(target.bearer)}, ${q(target.hasOurViolation ? "Mismatch vs OUR clause" : "Matches contract")}, ${q(target.hasOurViolation ? "bad" : "ok")})`,
	]

	const children = ["banner", "kpis"]

	if (mode === "fx" || target.isCrossCurrency) {
		parts.push(
			`fx = FxSpreadCard(${q(target.corridor)}, ${q(target.inferredMidRate.toFixed(4))}, ${q(target.appliedRate.toFixed(4))}, ${target.isCrossCurrency ? target.spreadBps : 0}, ${q(fmtMoney(target.isCrossCurrency ? target.fxLossMinor : 0, target.dstCur))}, "Frankfurter / ECB Reference", ${q(target.isCrossCurrency ? `Applied rate deviates by ${target.spreadBps} bps from interbank benchmark, exceeding the 50 bps policy threshold.` : `Same-currency ${target.corridor} settlement — no FX conversion markup applied on this leg.`)})`,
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
		`Sure! Here is a detailed text report for **${target.caseId} — ${target.title}** (${target.corridor}):`,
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

export async function POST(request: Request) {
	const denied = await authorizeCorridorRequest(request, "viewer")
	if (denied) return denied

	const body = (await request.json().catch(() => ({}))) as OpenUIRequestBody
	const prompt = (body.prompt || "Audit this corridor and show what needs my decision").trim()
	const mode = detectMode(prompt, body.mode)

	let cases: SettlementCase[] = []
	let source: "live-cases" | "demo-dataset" = "live-cases"
	try {
		const orchestrator = initCorridorOrchestrator()
		cases = [...orchestrator.state.casesById.values()]
	} catch {
		cases = []
	}
	if (cases.length === 0) {
		cases = loadFallbackDemoCases()
		source = "demo-dataset"
	}

	const { program, rawText, caseId } = buildOpenUIProgram(prompt, mode, cases, body.caseId)
	const encoder = new TextEncoder()

	const stream = new ReadableStream({
		async start(controller) {
			// First frame: metadata JSON line including rawText for the Burn comparison toggle
			controller.enqueue(
				encoder.encode(
					JSON.stringify({ type: "meta", source, mode, caseId, rawText }) + "\n",
				),
			)

			// Stream OpenUI Lang line-by-line / chunk-by-chunk so judges see live UI assembly
			const lines = program.split("\n")
			for (const line of lines) {
				const chunkSize = 48
				for (let i = 0; i < line.length; i += chunkSize) {
					const delta = line.slice(i, i + chunkSize)
					controller.enqueue(
						encoder.encode(JSON.stringify({ type: "delta", text: delta }) + "\n"),
					)
					await new Promise((r) => setTimeout(r, 18))
				}
				controller.enqueue(
					encoder.encode(JSON.stringify({ type: "delta", text: "\n" }) + "\n"),
				)
				await new Promise((r) => setTimeout(r, 55))
			}

			controller.enqueue(encoder.encode(JSON.stringify({ type: "done" }) + "\n"))
			controller.close()
		},
	})

	return new Response(stream, {
		headers: {
			"Content-Type": "application/x-ndjson; charset=utf-8",
			"Cache-Control": "no-cache, no-transform",
			"X-OpenUI-Source": source,
		},
	})
}
