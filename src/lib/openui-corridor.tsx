"use client"

import React, { useEffect, useState } from "react"
import {
	AlertTriangle,
	ArrowRight,
	CheckCircle2,
	FileSearch,
	Flag,
	Scale,
	ShieldAlert,
	ShieldCheck,
	Sparkles,
	XCircle,
} from "lucide-react"
import {
	defineComponent,
	useIsStreaming,
	useTriggerAction,
} from "@openuidev/react-lang"
import { openuiLibrary } from "@openuidev/react-ui/genui-lib"
import { z } from "zod/v4"
import { cn } from "@/lib/utils"

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function toneBadgeClasses(tone?: string) {
	switch ((tone ?? "neutral").toLowerCase()) {
		case "ok":
		case "pass":
		case "verified":
			return "border-[#225b51] bg-[#0d2725] text-[#75e4c7]"
		case "warn":
		case "warning":
		case "review":
		case "hold":
			return "border-[#674b23] bg-[#2c2111] text-[#f0c77f]"
		case "bad":
		case "critical":
		case "violation":
		case "error":
		case "reject":
			return "border-red-500/40 bg-red-950/50 text-red-300"
		default:
			return "border-[#243642] bg-[#101820] text-[#c7d3d6]"
	}
}

function toneBorderClasses(tone?: string) {
	switch ((tone ?? "neutral").toLowerCase()) {
		case "ok":
		case "pass":
			return "border-[#225b51] bg-[#091817]"
		case "warn":
		case "warning":
		case "review":
			return "border-[#674b23] bg-[#1b150c]"
		case "bad":
		case "critical":
		case "violation":
			return "border-red-500/40 bg-[#1a0d10]"
		default:
			return "border-[#1c2a33] bg-[#0b1218]"
	}
}

// ---------------------------------------------------------------------------
// Layout Components
// ---------------------------------------------------------------------------

export const AuditStack = defineComponent({
	name: "AuditStack",
	description: "Vertical layout container that stacks OpenUI audit components.",
	props: z.object({
		children: z.array(z.any()),
		gap: z.enum(["sm", "md", "lg"]).optional(),
	}),
	component: ({ props, renderNode, bindSource }) => {
		const gapClass = props.gap === "sm" ? "space-y-2.5" : props.gap === "lg" ? "space-y-6" : "space-y-4"
		return (
			<div {...bindSource?.()} className={cn("w-full", gapClass)}>
				{props.children.map((child, idx) => (
					<React.Fragment key={idx}>{renderNode(child)}</React.Fragment>
				))}
			</div>
		)
	},
})

export const AuditGrid = defineComponent({
	name: "AuditGrid",
	description: "Responsive multi-column grid for KPI tiles or side-by-side cards.",
	props: z.object({
		children: z.array(z.any()),
		columns: z.number().optional(),
	}),
	component: ({ props, renderNode, bindSource }) => {
		const cols = props.columns ?? 3
		const gridClass =
			cols <= 2
				? "grid-cols-1 md:grid-cols-2"
				: cols >= 4
					? "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4"
					: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
		return (
			<div {...bindSource?.()} className={cn("grid w-full gap-3", gridClass)}>
				{props.children.map((child, idx) => (
					<React.Fragment key={idx}>{renderNode(child)}</React.Fragment>
				))}
			</div>
		)
	},
})

// ---------------------------------------------------------------------------
// Domain Components
// ---------------------------------------------------------------------------

function VerdictBannerInner({
	caseId,
	title,
	corridor,
	verdict,
	tone,
	impact,
	summary,
}: {
	caseId: string
	title: string
	corridor: string
	verdict: string
	tone: string
	impact: string
	summary: string
}) {
	const triggerAction = useTriggerAction()
	const isStreaming = useIsStreaming()
	const isBad = ["bad", "critical", "violation", "error"].includes(tone.toLowerCase())
	const isWarn = ["warn", "warning", "review", "hold"].includes(tone.toLowerCase())
	const Icon = isBad ? ShieldAlert : isWarn ? AlertTriangle : ShieldCheck

	return (
		<div
			className={cn(
				"relative overflow-hidden rounded-2xl border p-5 transition-all",
				toneBorderClasses(tone),
			)}
		>
			<div className="flex flex-wrap items-start justify-between gap-4">
				<div className="min-w-0 flex-1 space-y-2">
					<div className="flex flex-wrap items-center gap-2">
						<button
							type="button"
							disabled={isStreaming}
							onClick={() =>
								triggerAction(`Open case review for ${caseId}`, undefined, {
									type: "open_review",
									params: { caseId, verdict },
								})
							}
							className="cursor-pointer rounded-md border border-[#243642] bg-[#0d141b] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#94aab2] transition-colors hover:border-[#75e4c7]/60 hover:text-white disabled:opacity-50"
						>
							{caseId}
						</button>
						<span className="inline-flex items-center gap-1 rounded-md border border-[#243642] bg-[#0d141b] px-2 py-0.5 text-[11px] font-semibold text-[#c7d3d6]">
							{corridor}
						</span>
						<button
							type="button"
							disabled={isStreaming}
							onClick={() =>
								triggerAction(`Open review inspector for ${caseId}`, undefined, {
									type: "open_review",
									params: { caseId, verdict },
								})
							}
							title="Click to open full case review and settlement inspector"
							className={cn(
								"inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-50",
								toneBadgeClasses(tone),
							)}
						>
							<Icon className="h-3.5 w-3.5" />
							{verdict}
							<ArrowRight className="h-3 w-3 opacity-80" />
						</button>
					</div>
					<h2 className="text-lg font-bold tracking-tight text-white">{title}</h2>
					<p className="max-w-3xl text-sm leading-relaxed text-[#b2c3c9]">{summary}</p>
				</div>
				<div className="shrink-0 rounded-xl border border-[#243642] bg-[#080d12]/80 px-4 py-3 text-right">
					<div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#7c929a]">
						Estimated Leakage
					</div>
					<div
						className={cn(
							"mt-1 font-mono text-2xl font-extrabold tabular-nums",
							isBad ? "text-red-300" : isWarn ? "text-[#f0c77f]" : "text-[#75e4c7]",
						)}
					>
						{impact}
					</div>
				</div>
			</div>
		</div>
	)
}

export const VerdictBanner = defineComponent({
	name: "VerdictBanner",
	description: "Headline verdict banner for a payment reconciliation case or corridor.",
	props: z.object({
		caseId: z.string(),
		title: z.string(),
		corridor: z.string(),
		verdict: z.string(),
		tone: z.string(),
		impact: z.string(),
		summary: z.string(),
	}),
	component: ({ props, bindSource }) => (
		<div {...bindSource?.()}>
			<VerdictBannerInner
				caseId={props.caseId}
				title={props.title}
				corridor={props.corridor}
				verdict={props.verdict}
				tone={props.tone}
				impact={props.impact}
				summary={props.summary}
			/>
		</div>
	),
})

export const MetricTile = defineComponent({
	name: "MetricTile",
	description: "Single KPI metric tile with label, value, subtitle, and tone.",
	props: z.object({
		label: z.string(),
		value: z.string(),
		subtitle: z.string(),
		tone: z.string().optional(),
	}),
	component: ({ props, bindSource }) => {
		const tone = (props.tone ?? "neutral").toLowerCase()
		const valColor =
			tone === "bad"
				? "text-red-300"
				: tone === "warn"
					? "text-[#f0c77f]"
					: tone === "ok"
						? "text-[#75e4c7]"
						: "text-white"
		return (
			<div
				{...bindSource?.()}
				className="rounded-xl border border-[#1c2a33] bg-[#0b1218] p-4 transition-colors hover:border-[#2a414e]"
			>
				<div className="text-[10px] font-bold uppercase tracking-[0.13em] text-[#7c929a]">
					{props.label}
				</div>
				<div className={cn("mt-1.5 font-mono text-xl font-bold tabular-nums", valColor)}>
					{props.value}
				</div>
				<div className="mt-1 text-xs text-[#8aa0a8]">{props.subtitle}</div>
			</div>
		)
	},
})

export const FxSpreadCard = defineComponent({
	name: "FxSpreadCard",
	description: "Visual FX rate comparison card showing mid-market vs. applied rate and hidden spread.",
	props: z.object({
		pair: z.string(),
		midMarketRate: z.string(),
		appliedRate: z.string(),
		spreadBps: z.number(),
		dollarImpact: z.string(),
		source: z.string(),
		note: z.string(),
	}),
	component: ({ props, bindSource }) => {
		const severity = props.spreadBps >= 80 ? "bad" : props.spreadBps >= 35 ? "warn" : "ok"
		const fillPct = props.spreadBps <= 0 ? 0 : Math.min(100, Math.max(6, Math.round((props.spreadBps / 250) * 100)))
		return (
			<div
				{...bindSource?.()}
				className="rounded-xl border border-[#1c2a33] bg-[#0b1218] p-4"
			>
				<div className="flex flex-wrap items-center justify-between gap-2">
					<div className="flex items-center gap-2">
						<Scale className="h-4 w-4 text-[#75e4c7]" />
						<h3 className="text-sm font-bold text-white">FX Spread Forensics · {props.pair}</h3>
					</div>
					<span
						className={cn(
							"rounded-lg border px-2.5 py-0.5 font-mono text-[11px] font-bold",
							toneBadgeClasses(severity),
						)}
					>
						{props.spreadBps.toFixed(0)} bps markup
					</span>
				</div>

				<div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
					<div className="rounded-lg border border-[#1a2831] bg-[#080d12] p-3">
						<div className="text-[10px] font-semibold uppercase tracking-wider text-[#7c929a]">
							Mid-Market Benchmark
						</div>
						<div className="mt-1 font-mono text-base font-bold text-[#75e4c7]">
							{props.midMarketRate}
						</div>
						<div className="mt-0.5 text-[11px] text-[#7c929a]">{props.source}</div>
					</div>
					<div className="rounded-lg border border-[#1a2831] bg-[#080d12] p-3">
						<div className="text-[10px] font-semibold uppercase tracking-wider text-[#7c929a]">
							Applied Bank Rate
						</div>
						<div className="mt-1 flex items-center gap-2 font-mono text-base font-bold text-white">
							<ArrowRight className="h-3.5 w-3.5 text-[#7c929a]" />
							{props.appliedRate}
						</div>
						<div className="mt-0.5 text-[11px] text-[#7c929a]">Observed on settlement</div>
					</div>
					<div className="rounded-lg border border-[#1a2831] bg-[#080d12] p-3">
						<div className="text-[10px] font-semibold uppercase tracking-wider text-[#7c929a]">
							Hidden Spread Cost
						</div>
						<div
							className={cn(
								"mt-1 font-mono text-base font-bold",
								severity === "bad" ? "text-red-300" : severity === "warn" ? "text-[#f0c77f]" : "text-[#75e4c7]",
							)}
						>
							{props.dollarImpact}
						</div>
						<div className="mt-0.5 text-[11px] text-[#7c929a]">vs. interbank rate</div>
					</div>
				</div>

				<div className="mt-4 space-y-1.5">
					<div className="flex justify-between text-[11px] text-[#8aa0a8]">
						<span>0 bps (interbank)</span>
						<span>Threshold: 50 bps</span>
						<span>250+ bps</span>
					</div>
					<div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[#131e26]">
						<div className="absolute bottom-0 left-[20%] top-0 z-10 w-px bg-[#f0c77f]/60" />
						<div
							className={cn(
								"h-full rounded-full transition-all duration-700",
								severity === "bad"
									? "bg-gradient-to-r from-[#f0c77f] to-red-500"
									: severity === "warn"
										? "bg-gradient-to-r from-[#75e4c7] to-[#f0c77f]"
										: "bg-[#75e4c7]",
							)}
							style={{ width: `${fillPct}%` }}
						/>
					</div>
				</div>

				<p className="mt-3 text-xs leading-relaxed text-[#9cb0b7]">{props.note}</p>
			</div>
		)
	},
})

const FeeRowSchema = z.object({
	item: z.string(),
	expected: z.string(),
	charged: z.string(),
	status: z.string(),
	note: z.string(),
})

function FeeAuditTableInner({
	title,
	caseId,
	rows,
}: {
	title: string
	caseId: string
	rows: Array<z.infer<typeof FeeRowSchema>>
}) {
	const triggerAction = useTriggerAction()
	const isStreaming = useIsStreaming()
	const [flagged, setFlagged] = useState<Record<string, boolean>>({})
	useEffect(() => {
		let cancelled = false
		void fetch("/api/openui/fee-flags", { cache: "no-store" }).then(async (response) => {
			if (!response.ok) return
			const payload = await response.json() as { flags?: Array<{ caseId?: string; item?: string }> }
			if (!cancelled) setFlagged(Object.fromEntries((payload.flags ?? []).filter((flag) => flag.caseId === caseId).map((flag) => [flag.item ?? "", true])))
		}).catch(() => undefined)
		return () => { cancelled = true }
	}, [caseId])

	const toggleFlag = (row: z.infer<typeof FeeRowSchema>) => {
		const next = !flagged[row.item]
		setFlagged((prev) => ({ ...prev, [row.item]: next }))
		triggerAction(
			`${next ? "Flag" : "Unflag"} fee "${row.item}" on ${caseId}`,
			undefined,
			{
				type: "flag_fee",
				params: { caseId, item: row.item, flagged: next, charged: row.charged, expected: row.expected },
			},
		)
	}

	return (
		<div className="overflow-hidden rounded-xl border border-[#1c2a33] bg-[#0b1218]">
			<div className="flex items-center justify-between border-b border-[#1c2a33] px-4 py-3">
				<h3 className="text-sm font-bold text-white">{title}</h3>
				<span className="text-[11px] text-[#7c929a]">
					Click any line item to flag for dispute
				</span>
			</div>
			<div className="overflow-x-auto">
				<table className="w-full text-left text-xs">
					<thead className="bg-[#080d12] text-[10px] font-bold uppercase tracking-wider text-[#7c929a]">
						<tr>
							<th className="px-4 py-2.5">Fee / Line Item</th>
							<th className="px-4 py-2.5">Expected</th>
							<th className="px-4 py-2.5">Charged</th>
							<th className="px-4 py-2.5">Status</th>
							<th className="px-4 py-2.5">Action</th>
						</tr>
					</thead>
					<tbody className="divide-y divide-[#152028]">
						{rows.map((row, idx) => {
							const isFlagged = Boolean(flagged[row.item])
							return (
								<tr
									key={`${row.item}-${idx}`}
									className={cn(
										"transition-colors hover:bg-[#0f1921]",
										isFlagged && "bg-red-950/20",
									)}
								>
									<td className="px-4 py-3">
										<div className="font-semibold text-[#e3edef]">{row.item}</div>
										<div className="mt-0.5 text-[11px] text-[#80969e]">{row.note}</div>
									</td>
									<td className="px-4 py-3 font-mono text-[#9db1b8]">{row.expected}</td>
									<td className="px-4 py-3 font-mono font-semibold text-white">{row.charged}</td>
									<td className="px-4 py-3">
										<span
											className={cn(
												"inline-flex rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase",
												toneBadgeClasses(row.status),
											)}
										>
											{row.status}
										</span>
									</td>
									<td className="px-4 py-3">
										<button
											type="button"
											disabled={isStreaming}
											onClick={() => toggleFlag(row)}
											className={cn(
												"inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50",
												isFlagged
													? "border-red-500/50 bg-red-950/60 text-red-200 hover:bg-red-900/60"
													: "border-[#2a3f4c] bg-[#101820] text-[#b2c3c9] hover:border-[#75e4c7]/50 hover:text-white",
											)}
										>
											<Flag className="h-3 w-3" />
											{isFlagged ? "Flagged" : "Flag"}
										</button>
									</td>
								</tr>
							)
						})}
					</tbody>
				</table>
			</div>
		</div>
	)
}

export const FeeAuditTable = defineComponent({
	name: "FeeAuditTable",
	description: "Interactive fee breakdown table where operators can flag fee lines for dispute.",
	props: z.object({
		title: z.string(),
		caseId: z.string(),
		rows: z.array(FeeRowSchema),
	}),
	component: ({ props, bindSource }) => (
		<div {...bindSource?.()}>
			<FeeAuditTableInner title={props.title} caseId={props.caseId} rows={props.rows} />
		</div>
	),
})

const EvidenceItemSchema = z.object({
	sourceType: z.string(),
	recordId: z.string(),
	field: z.string(),
	excerpt: z.string(),
})

function EvidenceListInner({
	title,
	items,
}: {
	title: string
	items: Array<z.infer<typeof EvidenceItemSchema>>
}) {
	const triggerAction = useTriggerAction()
	const isStreaming = useIsStreaming()

	return (
		<div className="rounded-xl border border-[#1c2a33] bg-[#0b1218] p-4">
			<div className="mb-3 flex items-center justify-between gap-2">
				<div className="flex items-center gap-2">
					<FileSearch className="h-4 w-4 text-[#75e4c7]" />
					<h3 className="text-sm font-bold text-white">{title}</h3>
				</div>
				<span className="text-[11px] text-[#7c929a]">Click any source to inspect</span>
			</div>
			<div className="space-y-2.5">
				{items.map((item, idx) => (
					<button
						key={`${item.recordId}-${idx}`}
						type="button"
						disabled={isStreaming}
						onClick={() =>
							triggerAction(`Open evidence ${item.sourceType} ${item.recordId}`, undefined, {
								type: "open_evidence",
								params: {
									sourceType: item.sourceType,
									recordId: item.recordId,
									field: item.field,
									excerpt: item.excerpt,
								},
							})
						}
						className="group w-full cursor-pointer rounded-lg border border-[#182630] bg-[#080d12] p-3 text-left transition-all hover:border-[#75e4c7]/60 hover:bg-[#0f1921] active:scale-[0.995] disabled:opacity-50"
					>
						<div className="flex flex-wrap items-center justify-between gap-2">
							<div className="flex flex-wrap items-center gap-2">
								<span className="rounded border border-[#225b51] bg-[#0d2725] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#75e4c7]">
									{item.sourceType}
								</span>
								<span className="font-mono text-[11px] font-semibold text-[#c7d3d6] group-hover:text-white">
									{item.recordId}
								</span>
								<span className="text-[11px] text-[#7c929a]">· {item.field}</span>
							</div>
							<span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#75e4c7] opacity-75 transition-opacity group-hover:opacity-100">
								Open source
								<ArrowRight className="h-3 w-3" />
							</span>
						</div>
						<p className="mt-1.5 font-mono text-[11px] leading-relaxed text-[#9cb0b7]">
							{item.excerpt}
						</p>
					</button>
				))}
			</div>
		</div>
	)
}

export const EvidenceList = defineComponent({
	name: "EvidenceList",
	description: "Source-linked audit evidence citations from MT103, CAMT.053, CSV, or invoices.",
	props: z.object({
		title: z.string(),
		items: z.array(EvidenceItemSchema),
	}),
	component: ({ props, bindSource }) => (
		<div {...bindSource?.()}>
			<EvidenceListInner title={props.title} items={props.items} />
		</div>
	),
})

const BarItemSchema = z.object({
	label: z.string(),
	value: z.number(),
	displayValue: z.string(),
	tone: z.string(),
})

export const CorridorBarChart = defineComponent({
	name: "CorridorBarChart",
	description: "Horizontal bar chart comparing leakage or spread across corridors or cases.",
	props: z.object({
		title: z.string(),
		subtitle: z.string(),
		bars: z.array(BarItemSchema),
	}),
	component: ({ props, bindSource }) => {
		const maxVal = Math.max(1, ...props.bars.map((b) => b.value))
		return (
			<div {...bindSource?.()} className="rounded-xl border border-[#1c2a33] bg-[#0b1218] p-4">
				<div className="mb-4">
					<h3 className="text-sm font-bold text-white">{props.title}</h3>
					<p className="text-xs text-[#80969e]">{props.subtitle}</p>
				</div>
				<div className="space-y-3">
					{props.bars.map((bar, idx) => {
						const pct = Math.max(4, Math.round((bar.value / maxVal) * 100))
						const barColor =
							bar.tone === "bad"
								? "bg-red-500"
								: bar.tone === "warn"
									? "bg-[#f0c77f]"
									: "bg-[#75e4c7]"
						return (
							<div key={`${bar.label}-${idx}`} className="space-y-1">
								<div className="flex items-center justify-between text-xs">
									<span className="font-semibold text-[#d2e0e4]">{bar.label}</span>
									<span className="font-mono font-bold text-white">{bar.displayValue}</span>
								</div>
								<div className="h-2.5 w-full overflow-hidden rounded-full bg-[#131e26]">
									<div
										className={cn("h-full rounded-full transition-all duration-700", barColor)}
										style={{ width: `${pct}%` }}
									/>
								</div>
							</div>
						)
					})}
				</div>
			</div>
		)
	},
})

function SettlementGateInner({
	caseId,
	prompt,
	recommendedAction,
	amountAtRisk,
}: {
	caseId: string
	prompt: string
	recommendedAction: string
	amountAtRisk: string
}) {
	const triggerAction = useTriggerAction()
	const isStreaming = useIsStreaming()
	const [reason, setReason] = useState("")
	const [selected, setSelected] = useState<"approve" | "reject" | "stop" | null>(null)

	const handleDecision = (decision: "approve" | "reject" | "stop") => {
		setSelected(decision)
		triggerAction(
			`Settlement decision: ${decision.toUpperCase()} for ${caseId}`,
			undefined,
			{
				type: "resolve_breakpoint",
				params: {
					caseId,
					decision,
					reason: reason.trim() || `Operator selected ${decision} via OpenUI Live gate`,
				},
			},
		)
	}

	return (
		<div className="rounded-xl border border-[#225b51]/70 bg-gradient-to-br from-[#0b1f1e] to-[#0b1218] p-4">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div>
					<div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.14em] text-[#75e4c7]">
						<Sparkles className="h-3.5 w-3.5" />
						Human-in-the-Loop Settlement Gate · {caseId}
					</div>
					<p className="mt-1.5 text-sm font-semibold text-white">{prompt}</p>
					<p className="mt-0.5 text-xs text-[#9cb0b7]">
						Recommended: <span className="font-semibold text-[#f0c77f]">{recommendedAction}</span>
					</p>
				</div>
				<div className="rounded-lg border border-[#243642] bg-[#080d12] px-3 py-1.5 text-right">
					<div className="text-[10px] uppercase tracking-wider text-[#7c929a]">At Risk</div>
					<div className="font-mono text-sm font-bold text-[#f0c77f]">{amountAtRisk}</div>
				</div>
			</div>

			<div className="mt-3">
				<input
					type="text"
					value={reason}
					onChange={(e) => setReason(e.target.value)}
					placeholder="Optional audit note (logged to breakpoint record)..."
					className="w-full rounded-lg border border-[#223440] bg-[#080d12] px-3 py-2 text-xs text-white placeholder:text-[#667c85] focus:border-[#75e4c7] focus:outline-none"
				/>
			</div>

			<div className="mt-3 flex flex-wrap gap-2">
				<button
					type="button"
					disabled={isStreaming}
					onClick={() => handleDecision("approve")}
					className={cn(
						"inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-bold transition-colors disabled:opacity-50",
						selected === "approve"
							? "border-[#75e4c7] bg-[#14433b] text-white"
							: "border-[#225b51] bg-[#0d2725] text-[#75e4c7] hover:bg-[#133834]",
					)}
				>
					<CheckCircle2 className="h-3.5 w-3.5" />
					Approve Settlement
				</button>
				<button
					type="button"
					disabled={isStreaming}
					onClick={() => handleDecision("reject")}
					className={cn(
						"inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-bold transition-colors disabled:opacity-50",
						selected === "reject"
							? "border-red-400 bg-red-900/70 text-white"
							: "border-red-500/40 bg-red-950/50 text-red-200 hover:bg-red-900/50",
					)}
				>
					<XCircle className="h-3.5 w-3.5" />
					Reject & Open Dispute
				</button>
				<button
					type="button"
					disabled={isStreaming}
					onClick={() => handleDecision("stop")}
					className={cn(
						"inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-bold transition-colors disabled:opacity-50",
						selected === "stop"
							? "border-[#f0c77f] bg-[#4a3619] text-white"
							: "border-[#674b23] bg-[#2c2111] text-[#f0c77f] hover:bg-[#3b2c17]",
					)}
				>
					<AlertTriangle className="h-3.5 w-3.5" />
					Hold for Review
				</button>
			</div>
		</div>
	)
}

export const SettlementGateCard = defineComponent({
	name: "SettlementGateCard",
	description: "Interactive approval gate wired to CorridorAudit's breakpoint resolution API.",
	props: z.object({
		caseId: z.string(),
		prompt: z.string(),
		recommendedAction: z.string(),
		amountAtRisk: z.string(),
	}),
	component: ({ props, bindSource }) => (
		<div {...bindSource?.()}>
			<SettlementGateInner
				caseId={props.caseId}
				prompt={props.prompt}
				recommendedAction={props.recommendedAction}
				amountAtRisk={props.amountAtRisk}
			/>
		</div>
	),
})

export const CalloutNote = defineComponent({
	name: "CalloutNote",
	description: "Concise callout summarizing next steps, dispute rationale, or compliance notes.",
	props: z.object({
		title: z.string(),
		body: z.string(),
		tone: z.string().optional(),
	}),
	component: ({ props, bindSource }) => (
		<div
			{...bindSource?.()}
			className={cn("rounded-xl border p-3.5", toneBorderClasses(props.tone))}
		>
			<div className="text-xs font-bold text-white">{props.title}</div>
			<p className="mt-1 text-xs leading-relaxed text-[#a8bcc3]">{props.body}</p>
		</div>
	),
})

function chartToneClasses(tone?: string): { text: string; bg: string } {
	switch ((tone ?? "ok").toLowerCase()) {
		case "bad":
		case "critical":
		case "violation":
		case "error":
			return { text: "text-red-400", bg: "bg-red-500" }
		case "warn":
		case "warning":
		case "review":
		case "hold":
			return { text: "text-[#f0c77f]", bg: "bg-[#f0c77f]" }
		case "info":
			return { text: "text-sky-300", bg: "bg-sky-400" }
		case "neutral":
			return { text: "text-[#9fb3ba]", bg: "bg-[#7c929a]" }
		default:
			return { text: "text-[#75e4c7]", bg: "bg-[#75e4c7]" }
	}
}

export const Sparkline = defineComponent({
	name: "Sparkline",
	description:
		"Compact inline trend chart for KPI tiles: a small polyline of numeric values (at least 2) with optional label and display value. Best for showing direction/momentum inside a KPI card.",
	props: z.object({
		label: z.string().optional(),
		values: z.array(z.number()).min(2),
		displayValue: z.string().optional(),
		tone: z.string().optional(),
	}),
	component: ({ props, bindSource }) => {
		const tone = chartToneClasses(props.tone)
		const min = Math.min(...props.values)
		const max = Math.max(...props.values)
		const range = max - min || 1
		const points = props.values
			.map((v, i) => {
				const x = (i / (props.values.length - 1)) * 100
				const y = 28 - ((v - min) / range) * 24
				return `${x.toFixed(1)},${y.toFixed(1)}`
			})
			.join(" ")
		return (
			<div {...bindSource?.()} className="rounded-xl border border-[#1c2a33] bg-[#0b1218] p-3.5">
				{(props.label || props.displayValue) && (
					<div className="mb-1.5 flex items-baseline justify-between gap-2">
						<span className="text-[10px] font-bold uppercase tracking-[0.13em] text-[#7c929a]">{props.label}</span>
						<span className="font-mono text-xs font-bold text-white">{props.displayValue}</span>
					</div>
				)}
				<svg viewBox="0 0 100 32" preserveAspectRatio="none" className={cn("h-9 w-full", tone.text)} aria-hidden="true">
					<polygon points={`0,32 ${points} 100,32`} fill="currentColor" opacity="0.15" stroke="none" />
					<polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
				</svg>
			</div>
		)
	},
})

export const ProgressBar = defineComponent({
	name: "ProgressBar",
	description:
		"Single labelled progress bar for budget-vs-actual, completion, quota or utilisation figures. Provide value and optional max (default 100) plus a displayValue such as '$316K of $516K'.",
	props: z.object({
		label: z.string(),
		value: z.number(),
		max: z.number().optional(),
		displayValue: z.string().optional(),
		tone: z.string().optional(),
	}),
	component: ({ props, bindSource }) => {
		const tone = chartToneClasses(props.tone)
		const max = props.max && props.max > 0 ? props.max : 100
		const pct = Math.max(0, Math.min(100, Math.round((props.value / max) * 100)))
		return (
			<div {...bindSource?.()} className="rounded-xl border border-[#1c2a33] bg-[#0b1218] p-3.5">
				<div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
					<span className="font-semibold text-[#d2e0e4]">{props.label}</span>
					<span className="font-mono font-bold text-white">{props.displayValue ?? `${pct}%`}</span>
				</div>
				<div className="h-2.5 w-full overflow-hidden rounded-full bg-[#131e26]">
					<div className={cn("h-full rounded-full transition-all duration-700", tone.bg)} style={{ width: `${pct}%` }} />
				</div>
			</div>
		)
	},
})

export const Heatmap = defineComponent({
	name: "Heatmap",
	description:
		"Calendar/activity heatmap grid where each numeric value becomes one cell, brighter for higher values. Best for daily activity, spend or error-density patterns over time.",
	props: z.object({
		label: z.string().optional(),
		values: z.array(z.number()).min(1),
		columns: z.number().optional(),
		tone: z.string().optional(),
	}),
	component: ({ props, bindSource }) => {
		const tone = chartToneClasses(props.tone)
		const min = Math.min(...props.values)
		const max = Math.max(...props.values)
		const range = max - min || 1
		const cols = props.columns && props.columns > 0 ? Math.round(props.columns) : 12
		return (
			<div {...bindSource?.()} className="rounded-xl border border-[#1c2a33] bg-[#0b1218] p-3.5">
				{props.label && <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.13em] text-[#7c929a]">{props.label}</div>}
				<div className="flex flex-wrap gap-1" style={{ maxWidth: `${cols * 16}px` }}>
					{props.values.map((v, i) => (
						<div
							key={i}
							title={String(v)}
							className={cn("h-3 w-3 rounded-[3px]", tone.bg)}
							style={{ opacity: 0.15 + ((v - min) / range) * 0.85 }}
						/>
					))}
				</div>
			</div>
		)
	},
})

export const Gauge = defineComponent({
	name: "Gauge",
	description:
		"Semicircular gauge for a single percentage-like reading (recovery rate, utilisation, health score). Provide value, optional max (default 100), and displayValue.",
	props: z.object({
		label: z.string(),
		value: z.number(),
		max: z.number().optional(),
		displayValue: z.string().optional(),
		tone: z.string().optional(),
	}),
	component: ({ props, bindSource }) => {
		const tone = chartToneClasses(props.tone)
		const max = props.max && props.max > 0 ? props.max : 100
		const ratio = Math.max(0, Math.min(1, props.value / max))
		const arcLength = Math.round(Math.PI * 80)
		return (
			<div {...bindSource?.()} className="rounded-xl border border-[#1c2a33] bg-[#0b1218] p-3.5 text-center">
				<svg viewBox="0 0 200 112" className="mx-auto w-full max-w-[220px]" aria-hidden="true">
					<path d="M20,104 A80,80 0 0 1 180,104" fill="none" strokeWidth="14" strokeLinecap="round" className="text-[#243642]" stroke="currentColor" />
					<path
						d="M20,104 A80,80 0 0 1 180,104"
						fill="none"
						strokeWidth="14"
						strokeLinecap="round"
						className={tone.text}
						stroke="currentColor"
						strokeDasharray={`${Math.round(ratio * arcLength)} ${arcLength}`}
					/>
				</svg>
				<div className="-mt-9 font-mono text-xl font-bold text-white">{props.displayValue ?? `${Math.round(ratio * 100)}%`}</div>
				<div className="mt-1 text-[10px] font-bold uppercase tracking-[0.13em] text-[#7c929a]">{props.label}</div>
			</div>
		)
	},
})

export const VisualPlaceholder = defineComponent({
	name: "VisualPlaceholder",
	description:
		"Decorative visual tile used instead of a photo when no real image URL is available: gradient panel with sparkles icon, title and optional subtitle. Never requires an image URL.",
	props: z.object({
		title: z.string(),
		subtitle: z.string().optional(),
		tone: z.string().optional(),
	}),
	component: ({ props, bindSource }) => (
		<div
			{...bindSource?.()}
			className="flex flex-col items-center justify-center rounded-xl border border-[#1c2a33] bg-gradient-to-br from-[#0d2725] to-[#131e26] p-6 text-center"
		>
			<div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 text-[#75e4c7]">
				<Sparkles className="h-5 w-5" />
			</div>
			<div className="text-sm font-bold text-white">{props.title}</div>
			{props.subtitle && <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#a8bcc3]">{props.subtitle}</p>}
		</div>
	),
})

// ---------------------------------------------------------------------------
// Exported OpenUI Library
// ---------------------------------------------------------------------------

export const corridorOpenUILibrary = openuiLibrary.extend({
	components: { add: [
		AuditStack,
		AuditGrid,
		VerdictBanner,
		MetricTile,
		FxSpreadCard,
		FeeAuditTable,
		EvidenceList,
		CorridorBarChart,
		SettlementGateCard,
		CalloutNote,
		Sparkline,
		ProgressBar,
		Heatmap,
		Gauge,
		VisualPlaceholder,
	] },
})
