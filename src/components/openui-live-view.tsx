"use client"

import React, { useCallback, useEffect, useRef, useState } from "react"
import {
	CheckCircle2,
	Code2,
	Flame,
	MessageSquareText,
	Play,
	RefreshCw,
	Sparkles,
	Zap,
} from "lucide-react"
import { Renderer, type ActionEvent } from "@openuidev/react-lang"
import { corridorOpenUILibrary } from "@/lib/openui-corridor"
import { SelectBox } from "@/components/ui/select-box"
import { MarkdownContent } from "@/components/markdown-content"
import { cn } from "@/lib/utils"
import type { CaseStreamEntry } from "./corridor-types"

interface OpenUILiveViewProps {
	casesMap: Record<string, CaseStreamEntry>
	caseOrder: string[]
	activeCaseId: string | null
	onResolveBreakpoint?: (
		caseId: string,
		decision: "approve" | "reject" | "stop",
		reason?: string,
	) => Promise<void> | void
	onOpenInspector?: (caseId: string, tab?: "ledger" | "technical" | "letter" | "preview" | "trace") => void
	onOpenVault?: () => void
	onOpenFlaggedPanel?: () => void
	actionLog: Array<{ id: string; message: string; status: "ok" | "info" | "warn"; ts: string }>
	setActionLog: React.Dispatch<React.SetStateAction<Array<{ id: string; message: string; status: "ok" | "info" | "warn"; ts: string }>>>
	terminalEvents: Array<{ id: string; timestamp: string; kind: string; text: string; agentName?: string; toolName?: string; caseId: string }>
}

type ViewMode = "ui" | "raw" | "source" | "log"

const OPENUI_CACHE_KEY = "corridor-openui-live-state-v1"

interface CachedOpenUIState {
	prompt: string
	selectedCaseId: string
	resolvedCaseId: string
	viewMode: ViewMode
	openuiResponse: string
	thinkingText: string
	showThinking: boolean
	rawText: string
	chatLiveStreamed: boolean
	flaggedCount: number
	actionLog: Array<{ id: string; message: string; status: "ok" | "info" | "warn"; ts: string }>
}

function readCachedState(): CachedOpenUIState | null {
	if (typeof window === "undefined") return null
	try {
		const raw = window.sessionStorage.getItem(OPENUI_CACHE_KEY)
		if (!raw) return null
		return JSON.parse(raw) as CachedOpenUIState
	} catch {
		return null
	}
}

function writeCachedState(state: CachedOpenUIState) {
	if (typeof window === "undefined") return
	try {
		window.sessionStorage.setItem(OPENUI_CACHE_KEY, JSON.stringify(state))
		window.dispatchEvent(new CustomEvent("corridor-openui-state", { detail: state }))
	} catch {
		// ignore quota errors
	}
}

const QUICK_PROMPTS: Array<{
	label: string
	prompt: string
	mode: "case" | "fx" | "approvals" | "compare"
}> = [
	{
		label: "Audit Case",
		prompt: "Audit this settlement case and show fee violations with evidence",
		mode: "case",
	},
	{
		label: "FX Spread Forensics",
		prompt: "Break down hidden FX spread markup vs interbank benchmark",
		mode: "fx",
	},
	{
		label: "Compare All Corridors",
		prompt: "Compare all corridors and rank highest leakage",
		mode: "compare",
	},
	{
		label: "Approval Queue",
		prompt: "What needs my settlement approval decision right now?",
		mode: "approvals",
	},
]

export function OpenUILiveView({
	casesMap,
	caseOrder,
	activeCaseId,
	onResolveBreakpoint,
	onOpenInspector,
	onOpenVault,
	onOpenFlaggedPanel,
	actionLog: externalActionLog,
	setActionLog: setExternalActionLog,
	terminalEvents,
}: OpenUILiveViewProps) {
	const hydratedRef = useRef(false)

	const [prompt, setPrompt] = useState("")
	const [selectedCaseId, setSelectedCaseId] = useState<string>(activeCaseId ?? "")
	const [viewMode, setViewMode] = useState<ViewMode>("ui")
	const [openuiResponse, setOpenuiResponse] = useState<string>("")
	const [thinkingText, setThinkingText] = useState<string>("")
	const [showThinking, setShowThinking] = useState<boolean>(false)
	const [rawText, setRawText] = useState<string>("")
	const [chatLiveStreamed, setChatLiveStreamed] = useState<boolean>(false)
	const thinkingEndRef = useRef<HTMLDivElement | null>(null)
	const [resolvedCaseId, setResolvedCaseId] = useState<string>("")
	const [isStreaming, setIsStreaming] = useState(false)
	const [burning, setBurning] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const actionLog = externalActionLog
	const setActionLog = setExternalActionLog
	const [flaggedCount, setFlaggedCount] = useState(0)
	const abortRef = useRef<AbortController | null>(null)
	const autoStartedRef = useRef(false)

	useEffect(() => {
		const saved = readCachedState()
		if (saved) {
			if (saved.prompt && saved.prompt !== QUICK_PROMPTS[0].prompt) setPrompt(saved.prompt)
			setSelectedCaseId(saved.selectedCaseId ?? "")
			setResolvedCaseId(saved.resolvedCaseId ?? "")
			setViewMode(saved.viewMode ?? "ui")
			setOpenuiResponse(saved.openuiResponse ?? "")
			setThinkingText(saved.thinkingText ?? "")
			setShowThinking(Boolean(saved.showThinking))
			setRawText(saved.rawText ?? "")
			setChatLiveStreamed(Boolean(saved.chatLiveStreamed))
			setFlaggedCount(saved.flaggedCount ?? 0)
			setActionLog(Array.isArray(saved.actionLog) ? saved.actionLog : [])
		}
		hydratedRef.current = true
	}, [])

	useEffect(() => {
		if (!hydratedRef.current) return
		writeCachedState({
			prompt,
			selectedCaseId,
			resolvedCaseId,
			viewMode,
			openuiResponse,
			thinkingText,
			showThinking,
			rawText,
			chatLiveStreamed,
			flaggedCount,
			actionLog,
		})
	}, [
		prompt,
		selectedCaseId,
		resolvedCaseId,
		viewMode,
		openuiResponse,
		thinkingText,
		showThinking,
		rawText,
		chatLiveStreamed,
		flaggedCount,
		actionLog,
	])

	useEffect(() => {
		let cancelled = false
		const loadFlags = () => {
			void fetch("/api/openui/fee-flags", { cache: "no-store" }).then(async (response) => {
				if (!response.ok) return
				const payload = await response.json() as { flags?: unknown[] }
				if (!cancelled) setFlaggedCount(payload.flags?.length ?? 0)
			}).catch(() => undefined)
		}
		loadFlags()
		window.addEventListener("corridor-fee-flags-changed", loadFlags)
		return () => {
			cancelled = true
			window.removeEventListener("corridor-fee-flags-changed", loadFlags)
		}
	}, [])

	const runStream = useCallback(
		async (
			nextPrompt: string,
			mode?: "case" | "fx" | "approvals" | "compare",
			overrideCaseId?: string,
			outputMode: "openui" | "chat" = "openui",
		) => {
			abortRef.current?.abort()
			const controller = new AbortController()
			abortRef.current = controller

			setError(null)
			setIsStreaming(true)
			if (outputMode === "chat") {
				setRawText("")
				setChatLiveStreamed(true)
			} else {
				setOpenuiResponse("")
				setRawText("")
				setChatLiveStreamed(false)
			}
			setThinkingText("")
			setShowThinking(true)
			setFlaggedCount(0)

			try {
				const res = await fetch("/api/openui/stream", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						prompt: nextPrompt,
						mode,
						outputMode,
						caseId: overrideCaseId !== undefined ? (overrideCaseId || undefined) : (selectedCaseId || undefined),
						appContext: {
							openuiActionLog: actionLog,
							terminalEvents: terminalEvents.slice(-100),
							queueCaseIds: caseOrder,
							selectedCaseAgentStreams: casesMap[overrideCaseId !== undefined ? overrideCaseId : selectedCaseId]?.agents ?? null,
						},
					}),
					signal: controller.signal,
				})
				if (!res.ok || !res.body) {
					throw new Error(`Stream request failed (${res.status})`)
				}

				const reader = res.body.getReader()
				const decoder = new TextDecoder()
				let buffer = ""
				let acc = ""
				let chatAcc = ""
				let thoughtAcc = ""

				while (true) {
					const { value, done } = await reader.read()
					if (done) break
					buffer += decoder.decode(value, { stream: true })
					const lines = buffer.split("\n")
					buffer = lines.pop() ?? ""

					for (const line of lines) {
						const trimmed = line.trim()
						if (!trimmed) continue
						const evt = JSON.parse(trimmed) as
							| {
									type: "meta"
									source: string
									caseId: string
									engine?: string
									provider?: string
							  }
							| { type: "error"; message: string }
							| { type: "thinking"; text: string }
							| { type: "chat_delta"; text: string }
							| { type: "replace"; text: string }
							| { type: "delta"; text: string }
							| { type: "done" }
						if (evt.type === "meta") {
							setResolvedCaseId(evt.caseId)
						} else if (evt.type === "error") {
							setError(evt.message)
						} else if (evt.type === "thinking") {
							thoughtAcc += evt.text
							setThinkingText(thoughtAcc)
							thinkingEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })
						} else if (evt.type === "chat_delta") {
							chatAcc += evt.text
							setRawText(chatAcc)
						} else if (evt.type === "replace") {
							acc = evt.text
							setOpenuiResponse(acc)
						} else if (evt.type === "delta") {
							acc += evt.text
							setOpenuiResponse(acc)
						} else if (evt.type === "done") {
							if (acc.trim() || chatAcc.trim()) setShowThinking(false)
						}
					}
				}
			} catch (err) {
				if ((err as { name?: string })?.name === "AbortError") return
				setError(err instanceof Error ? err.message : String(err))
			} finally {
				setIsStreaming(false)
			}
		},
		[selectedCaseId],
	)

	// Auto-stream only when no saved session state exists yet
	useEffect(() => {
		if (autoStartedRef.current) return
		autoStartedRef.current = true
		const existing = readCachedState()
		if (existing?.openuiResponse?.trim() || existing?.rawText?.trim()) {
			return () => abortRef.current?.abort()
		}
		return () => abortRef.current?.abort()
	}, [activeCaseId, runStream])

	const handleBurnToggle = () => {
		if (viewMode === "raw") {
			setBurning(true)
			setTimeout(() => {
				setViewMode("ui")
				setBurning(false)
			}, 320)
		} else {
			setViewMode("raw")
		}
	}

	const handleOpenUIAction = useCallback(
		async (event: ActionEvent) => {
			const ts = new Date().toLocaleTimeString("en-US", { hour12: false })
			const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
			const params = (event.params ?? {}) as Record<string, unknown>

			if (event.type === "open_review") {
				const caseId = String(params.caseId ?? resolvedCaseId ?? "")
				if (caseId && onOpenInspector && casesMap[caseId]) {
					onOpenInspector(caseId, "ledger")
				} else if (caseId && onOpenInspector) {
					onOpenInspector(caseId, "technical")
				}
				setActionLog((prev) => [
					{
						id,
						ts,
						status: "info",
						message: `Opened full review inspector for ${caseId}`,
					},
					...prev.slice(0, 4),
				])
				return
			}

			if (event.type === "open_evidence") {
				const targetCase = resolvedCaseId || selectedCaseId || activeCaseId || ""
				const sourceType = String(params.sourceType ?? "source")
				const recordId = String(params.recordId ?? "")
				if (targetCase && onOpenInspector && casesMap[targetCase]) {
					onOpenInspector(targetCase, "preview")
				} else if (onOpenVault) {
					onOpenVault()
				}
				setActionLog((prev) => [
					{
						id,
						ts,
						status: "info",
						message: `Opened source evidence ${sourceType.toUpperCase()} (${recordId}) in preview inspector`,
					},
					...prev.slice(0, 4),
				])
				return
			}

			if (event.type === "flag_fee") {
				const isFlagged = Boolean(params.flagged)
				try {
					const response = await fetch("/api/openui/fee-flags", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })
					const result = await response.json().catch(() => null) as { error?: string } | null
					if (!response.ok) throw new Error(result?.error || `Could not save fee flag (${response.status}).`)
				} catch (err) {
					setActionLog((prev) => [{ id, ts, status: "warn", message: err instanceof Error ? err.message : "Could not save fee flag." }, ...prev.slice(0, 4)])
					return
				}
				setFlaggedCount((c) => Math.max(0, c + (isFlagged ? 1 : -1)))
				window.dispatchEvent(new Event("corridor-fee-flags-changed"))
				setActionLog((prev) => [
					{
						id,
						ts,
						status: isFlagged ? "warn" : "info",
						message: `${isFlagged ? "Flagged" : "Cleared"} fee dispute item "${String(params.item ?? "")}" (${String(params.charged ?? "")}) on ${String(params.caseId ?? "")}`,
					},
					...prev.slice(0, 4),
				])
				return
			}

			if (event.type === "resolve_breakpoint") {
				const caseId = String(params.caseId ?? resolvedCaseId ?? "")
				const decision = String(params.decision ?? "approve") as "approve" | "reject" | "stop"
				const reason = String(params.reason ?? "Resolved via OpenUI Live Gate")

				const hasPendingBreakpoint = Boolean(caseId && casesMap[caseId]?.pending)
				let persisted = false

				if (!hasPendingBreakpoint || !onResolveBreakpoint) {
					setActionLog((prev) => [{ id, ts, status: "warn", message: `No active approval is waiting for ${caseId || "this case"}. No decision was saved.` }, ...prev.slice(0, 4)])
					return
				}
				try {
					await onResolveBreakpoint(caseId, decision, reason)
					persisted = true
				} catch (err) {
					setActionLog((prev) => [{ id, ts, status: "warn", message: err instanceof Error ? err.message : "Could not save the settlement decision. Please try again." }, ...prev.slice(0, 4)])
					return
				}

				setActionLog((prev) => [
					{
						id,
						ts,
						status: decision === "reject" ? "warn" : "ok",
						message: persisted ? `Settlement decision ${decision.toUpperCase()} saved for ${caseId}.` : `Settlement decision was not saved for ${caseId}.`,
					},
					...prev.slice(0, 4),
				])
				return
			}

			setActionLog((prev) => [
				{
					id,
					ts,
					status: "info",
					message: event.humanFriendlyMessage || `Action triggered: ${event.type}`,
				},
				...prev.slice(0, 4),
			])
		},
		[activeCaseId, casesMap, onOpenInspector, onOpenVault, onResolveBreakpoint, resolvedCaseId, selectedCaseId],
	)

	const seenIds = new Set<string>()
	const availableCases = caseOrder
		.map((id) => casesMap[id])
		.filter((c): c is CaseStreamEntry => {
			if (!c || seenIds.has(c.caseId)) return false
			seenIds.add(c.caseId)
			return true
		})

	return (
		<div className="mx-auto w-full max-w-6xl space-y-4 pb-8">
			{/* Hero Header */}
			<div className="rounded-2xl border border-[#225b51]/60 bg-gradient-to-r from-[#0a1c1b] via-[#0c151d] to-[#1a130b] p-5">
				<div className="flex flex-wrap items-center justify-between gap-4">
					<div className="space-y-1.5">
						<div className="flex flex-wrap items-center gap-2">
							<span className="inline-flex items-center gap-1.5 rounded-lg border border-[#225b51] bg-[#0d2725] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#75e4c7]">
								<Sparkles className="h-3 w-3" />
								OpenUI Lang · Streaming
							</span>
							<span className="inline-flex items-center gap-1.5 rounded-lg border border-orange-500/40 bg-orange-950/50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-orange-300">
								<Flame className="h-3 w-3" />
								Burn The Chat
							</span>
						</div>
						<h1 className="text-xl font-extrabold tracking-tight text-white">
							Stop reading payment audit essays. Answer with live UI.
						</h1>
						<p className="max-w-2xl text-xs leading-relaxed text-[#9cb0b7]">
							Ask any reconciliation question and watch <code className="rounded bg-[#111c24] px-1.5 py-0.5 font-mono text-[#75e4c7]">@openuidev/react-lang</code> stream interactive verdict cards, FX spread forensics, disputable fee tables, and one-click settlement approval gates.
						</p>
					</div>

					{/* View Mode Switcher + Burn Button */}
					<div className="flex flex-wrap items-center gap-2">
						<div className="flex items-center rounded-xl border border-[#1f303a] bg-[#080d12] p-1">
							<button
								type="button"
								onClick={() => setViewMode("ui")}
								className={cn(
									"inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors",
									viewMode === "ui"
										? "bg-[#0d2725] text-[#75e4c7]"
										: "text-[#80969e] hover:text-white",
								)}
							>
								<Zap className="h-3.5 w-3.5" />
								Live UI
							</button>
							<button
								type="button"
								onClick={() => {
									setViewMode("raw")
									if (!chatLiveStreamed) {
										void runStream(prompt, undefined, selectedCaseId || undefined, "chat")
									}
								}}
								className={cn(
									"inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors",
									viewMode === "raw"
										? "bg-[#2c2111] text-[#f0c77f]"
										: "text-[#80969e] hover:text-white",
								)}
							>
								<MessageSquareText className="h-3.5 w-3.5" />
								Typical Chat
							</button>
							<button
								type="button"
								onClick={() => setViewMode("source")}
								className={cn(
									"inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors",
									viewMode === "source"
										? "bg-[#14232e] text-[#c7d3d6]"
										: "text-[#80969e] hover:text-white",
								)}
							>
								<Code2 className="h-3.5 w-3.5" />
								OpenUI Lang
							</button>
						</div>
					</div>
				</div>

				{/* Composer inside banner */}
				<div className="mt-4 space-y-3">
					<form
						onSubmit={(e) => {
							e.preventDefault()
							void runStream(prompt, undefined, undefined, viewMode === "raw" ? "chat" : "openui")
						}}
						className="flex flex-wrap items-center gap-2"
					>
						{availableCases.length > 0 && (
							<SelectBox
								value={selectedCaseId}
								onChange={(val) => setSelectedCaseId(val)}
								className="w-full sm:w-[230px]"
								buttonClassName="rounded-xl border-[#243642] font-mono text-xs text-[#c7d3d6] hover:border-[#3c5966] focus:border-[#75e4c7]"
								menuClassName="min-w-[260px] rounded-xl border-[#283c48] bg-[#0b1218] p-1.5 shadow-2xl shadow-black/60"
								options={[
									{
										value: "",
										label: "Auto-pick priority case",
										description: "Selects best violation or FX case",
									},
									...availableCases.map((c) => ({
										value: c.caseId,
										label: `${c.caseId} (${c.corridor || "case"})`,
										description: c.title,
									})),
								]}
							/>
						)}
						<input
							type="text"
							value={prompt}
							onChange={(e) => setPrompt(e.target.value)}
									placeholder="Ask anything about the selected case or loaded cases..."
							className="h-9 min-w-[220px] flex-1 rounded-lg border border-[#243642] bg-[#080d12] px-3 text-xs text-white placeholder:text-[#667c85] focus:border-[#75e4c7] focus:outline-none"
						/>
						<button
							type="submit"
							disabled={isStreaming || !prompt.trim()}
							className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-bold text-white transition-colors hover:bg-emerald-500 disabled:opacity-60"
						>
							{isStreaming ? (
								<>
									<RefreshCw className="h-3.5 w-3.5 animate-spin" />
									Streaming...
								</>
							) : (
								<>
									<Play className="h-3.5 w-3.5" />
									{viewMode === "raw" ? "Stream Chat" : "Stream UI"}
								</>
							)}
						</button>
					</form>

					<div className="flex flex-wrap items-center justify-between gap-2">
						<div className="flex flex-wrap gap-1.5">
							{QUICK_PROMPTS.map((qp) => (
								<button
									key={qp.label}
									type="button"
									onClick={() => {
										setPrompt(qp.prompt)
										setViewMode("ui")
										setSelectedCaseId("")
										void runStream(qp.prompt, qp.mode, "")
									}}
									className="rounded-lg border border-[#243642] bg-[#080d12] px-3 py-1 text-[11px] font-semibold text-[#a8bcc3] transition-colors hover:border-[#75e4c7]/60 hover:text-white"
								>
									{qp.label}
								</button>
							))}
						</div>
						{flaggedCount > 0 && (
							<button
								type="button"
								onClick={() => onOpenFlaggedPanel?.()}
								title="Open flagged fee disputes in the right-side panel"
								className="cursor-pointer rounded-lg border border-red-500/40 bg-red-950/60 px-2.5 py-0.5 text-[11px] font-bold text-red-200 transition-colors hover:bg-red-900/60"
							>
								{flaggedCount} fee{flaggedCount === 1 ? "" : "s"} flagged for dispute
							</button>
						)}
					</div>
				</div>
			</div>

			{/* Error Banner */}
			{error && (
				<div className="rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-3 text-xs text-red-200">
					Stream error: {error}
				</div>
			)}

			{/* Main Streaming Surface */}
			<div
				className={cn(
					"transition-all duration-300",
					burning && "scale-[0.985] opacity-40 blur-[1px]",
				)}
			>
				{viewMode === "ui" && (
					<div className="space-y-3">
						{(isStreaming || thinkingText) && (
							<div className="overflow-hidden rounded-xl border border-[#1c2a33] bg-[#0b1218]">
								<button
									type="button"
									onClick={() => setShowThinking((v) => !v)}
									className="flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-[11px] font-semibold text-[#75e4c7] transition-colors hover:bg-[#0f1921]"
								>
									<span className="flex items-center gap-2">
										<span
											className={cn(
												"h-2 w-2 rounded-full bg-[#75e4c7]",
												isStreaming && "animate-pulse",
											)}
										/>
										{isStreaming
											? openuiResponse
												? "Streaming live OpenUI Lang interface..."
												: "Model thinking in real time..."
											: "Reasoning trace"}
										{thinkingText && (
											<span className="font-mono text-[10px] font-normal text-[#7c929a]">
												({thinkingText.length} chars)
											</span>
										)}
									</span>
									<span className="text-[10px] text-[#7c929a]">
										{showThinking ? "Hide" : "Show"}
									</span>
								</button>
								{showThinking && (
									<div className="max-h-40 overflow-y-auto border-t border-[#1c2a33] bg-[#080d12] px-3.5 py-2.5 font-mono text-[11px] leading-relaxed text-[#9cb0b7] whitespace-pre-wrap">
										{thinkingText || "Waiting for reasoning stream..."}
										<div ref={thinkingEndRef} />
									</div>
								)}
							</div>
						)}
						<Renderer
							library={corridorOpenUILibrary}
							toolProvider={{
								get_selected_case: async (args) => {
									const response = await fetch("/api/history", { cache: "no-store" })
									if (!response.ok) throw new Error(`Could not load cases (${response.status}).`)
									const history = await response.json() as { cases?: Array<Record<string, unknown> & { caseId?: string }> }
									const caseId = String(args.caseId ?? selectedCaseId ?? activeCaseId ?? "")
									return history.cases?.find((item) => item.caseId === caseId) ?? null
								},
								list_cases: async () => {
									const response = await fetch("/api/history", { cache: "no-store" })
									if (!response.ok) throw new Error(`Could not load cases (${response.status}).`)
									const history = await response.json() as { cases?: unknown[]; queueStats?: unknown }
									return { cases: history.cases ?? [], queue: history.queueStats ?? null }
								},
								query_cases: async (args) => {
									const response = await fetch("/api/history", { cache: "no-store" })
									if (!response.ok) throw new Error(`Could not load cases (${response.status}).`)
									const history = await response.json() as { cases?: Array<Record<string, unknown> & { caseId?: string }> }
									const text = String(args.text ?? args.corridor ?? "").toLowerCase()
									const currency = String(args.currency ?? "").toUpperCase()
									const limit = Math.min(Math.max(Number(args.limit ?? 20) || 20, 1), 50)
									let cases = history.cases ?? []
									if (text) cases = cases.filter((c) => JSON.stringify(c).toLowerCase().includes(text))
									if (currency) cases = cases.filter((c) => JSON.stringify(c).toUpperCase().includes(`"${currency}"`))
									return cases.slice(0, limit).map((c) => {
										const invoice = (c.invoice ?? {}) as Record<string, any>
										const wire = (c.wire ?? {}) as Record<string, any>
										const srcCur = invoice.expectedAmount?.currency ?? wire.instructedAmount?.currency ?? "?"
										const dstCur = wire.settledAmount?.currency ?? srcCur
										return {
											caseId: c.caseId,
											title: c.title,
											corridor: `${srcCur} → ${dstCur}`,
											invoiced: invoice.expectedAmount ?? null,
											settled: wire.settledAmount ?? null,
										}
									})
								},
								get_case_trace: async (args) => {
									const response = await fetch("/api/history", { cache: "no-store" })
									if (!response.ok) throw new Error(`Could not load trace (${response.status}).`)
									const history = await response.json() as { cases?: Array<Record<string, unknown> & { caseId?: string }> }
									const caseId = String(args.caseId ?? selectedCaseId ?? activeCaseId ?? "")
									const selected = history.cases?.find((item) => item.caseId === caseId)
									return selected?.trajectory ?? []
								},
								flag_fee: async (args) => {
									const response = await fetch("/api/openui/fee-flags", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(args) })
									const result = await response.json().catch(() => null)
									if (!response.ok) throw new Error(result?.error || `Could not save fee flag (${response.status}).`)
									return result
								},
								resolve_breakpoint: async (args) => {
									const caseId = String(args.caseId ?? "")
									const response = await fetch(`/api/breakpoints/${encodeURIComponent(caseId)}/resolve`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ approvalId: args.approvalId, decision: args.decision, reason: args.reason }) })
									const result = await response.json().catch(() => null)
									if (!response.ok) throw new Error(result?.error || `Could not save settlement decision (${response.status}).`)
									return result
								},
							}}
							onError={(errors) => {
								if (errors.length === 0) {
									if (!isStreaming) setError(null)
									return
								}
								console.warn("[OpenUI validation warning]", errors)
								if (!isStreaming) {
									setError(`Some generated sections were invalid and were skipped (${errors.length}). Re-run or rephrase for a clean render.`)
								}
							}}
							response={openuiResponse || null}
							isStreaming={isStreaming}
							onAction={(evt) => {
								void handleOpenUIAction(evt)
							}}
						/>
					</div>
				)}

				{viewMode === "raw" && (
					<div className="rounded-2xl border border-[#674b23] bg-[#16110a] p-5 space-y-4">
						<div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#3a2b14] pb-3">
							<div>
								<div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#f0c77f]">
									Typical AI Chat Response (Wall of Text)
								</div>
								<p className="mt-0.5 text-xs text-[#b7a588]">
									Hard to scan, nothing clickable, no inline approval gate.
								</p>
							</div>
							<button
								type="button"
								onClick={handleBurnToggle}
								className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-orange-600 to-red-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-lg shadow-orange-950/60 transition-transform hover:scale-[1.02]"
							>
								<Flame className="h-4 w-4" />
								Burn this into OpenUI
							</button>
						</div>
						{isStreaming && (
							<div className="overflow-hidden rounded-xl border border-[#3a2b14] bg-[#0b1218]">
								<div className="flex items-center gap-2 px-3.5 py-2 text-[11px] font-semibold text-[#f0c77f]">
									<span className="h-2 w-2 animate-pulse rounded-full bg-[#f0c77f]" />
									{rawText ? "Streaming plain-text LLM response..." : "Model thinking in real time..."}
								</div>
								{thinkingText && (
									<div className="max-h-32 overflow-y-auto border-t border-[#3a2b14] bg-[#080d12] px-3.5 py-2 font-mono text-[11px] leading-relaxed text-[#9cb0b7] whitespace-pre-wrap">
										{thinkingText}
									</div>
								)}
							</div>
						)}
						<div className="text-sm leading-relaxed text-[#e6dac4]">
							{rawText ? (
								<MarkdownContent markdown={rawText} />
							) : (
								"Run a prompt to compare raw text vs. streaming OpenUI."
							)}
						</div>
					</div>
				)}

				{viewMode === "source" && (
					<div className="overflow-hidden rounded-2xl border border-[#1c2a33] bg-[#060a0e]">
						<div className="flex items-center justify-between border-b border-[#1c2a33] px-4 py-2.5">
							<span className="font-mono text-[11px] font-bold text-[#75e4c7]">
								Streaming OpenUI Lang Program ({openuiResponse.length} chars)
							</span>
							<button
								type="button"
								onClick={() => setViewMode("ui")}
								className="text-[11px] font-semibold text-[#9cb0b7] hover:text-white"
							>
								Back to rendered UI →
							</button>
						</div>
						<pre className="max-h-[520px] overflow-auto p-4 font-mono text-[11.5px] leading-relaxed text-[#c9e6df]">
							{openuiResponse || "// Waiting for OpenUI Lang stream…"}
						</pre>
					</div>
				)}

				{viewMode === "log" && (
					<div className="rounded-2xl border border-[#1c2a33] bg-[#080d12] p-4">
						<div className="mb-3 flex items-center justify-between border-b border-[#1c2a33] pb-2">
							<h2 className="text-xs font-bold uppercase tracking-[0.14em] text-[#9cb0b7]">Live OpenUI Action Log</h2>
							<span className="text-[10px] text-[#7c929a]">Latest {actionLog.length} actions</span>
						</div>
						{actionLog.length === 0 ? (
							<p className="text-xs text-[#80969e]">No OpenUI actions yet. Flag a fee or make a settlement decision to see it here.</p>
						) : (
							<div className="space-y-2">
								{actionLog.map((entry) => (
									<div key={entry.id} className="flex items-start gap-2 rounded-lg border border-[#152028] bg-[#0b1218] px-3 py-2 text-xs text-[#c7d3d6]">
										<CheckCircle2 className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", entry.status === "ok" ? "text-[#75e4c7]" : entry.status === "warn" ? "text-[#f0c77f]" : "text-[#80969e]")} />
										<span className="font-mono text-[10px] text-[#6d838b]">{entry.ts}</span>
										<span>{entry.message}</span>
									</div>
								))}
							</div>
						)}
					</div>
				)}
			</div>
		</div>
	)
}
