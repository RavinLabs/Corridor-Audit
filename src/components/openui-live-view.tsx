"use client"

import React, { useCallback, useEffect, useRef, useState } from "react"
import {
	Archive,
	ArchiveRestore,
	Check,
	CheckCircle2,
	Code2,
	Flame,
	History,
	MessageSquareText,
	Pencil,
	Play,
	Plus,
	Send,
	Square,
	Trash2,
	X,
	Zap,
} from "lucide-react"
import { Renderer, type ActionEvent } from "@openuidev/react-lang"
import { corridorOpenUILibrary } from "@/lib/openui-corridor"
import { SelectBox } from "@/components/ui/select-box"
import { MarkdownContent } from "@/components/markdown-content"
import { WaveSpinner } from "@/components/ui/wave-spinner"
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

const ACTIVE_CONVERSATION_KEY = "corridor-openui-active-conversation-v1"

interface ConversationTurn {
	id: string
	userText: string
	caseId: string | null
	viewMode: string
	assistantText: string
	createdAt: string
}

interface ConversationListItem {
	id: string
	title: string
	archived?: boolean
	archivedAt?: string | null
	createdAt: string
	updatedAt: string
	messageCount: number
}

function groupConversationLabel(updatedAt: string): "Today" | "Previous 7 days" | "Older than a week" {
	const t = new Date(updatedAt).getTime()
	const now = new Date()
	const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
	if (t >= startToday) return "Today"
	if (t >= startToday - 7 * 86_400_000) return "Previous 7 days"
	return "Older than a week"
}

const CASE_STATUS_LABELS: Record<string, string> = {
	CLEAN: "Clean",
	RECOVERABLE_FEE_VIOLATION: "Fee violation",
	VARIANCE_DETECTED: "Variance detected",
	VARIANCE_WITHIN_THRESHOLD: "Variance within threshold",
	EVIDENCE_INCOMPLETE: "Evidence incomplete",
	DUPLICATE_WIRE: "Duplicate wire",
	ORPHAN_MATCHED: "Orphan matched",
	FX_MARKUP_ALERT: "FX markup alert",
	ABORTED_BY_OPERATOR: "Aborted",
	REVIEW_REQUEST_INVALIDATED: "Review invalidated",
}

function cleanPromptTitle(prompt: string): string {
	let text = prompt.replace(/\s+/g, " ").trim()
	while (/^(please|can you|could you|kindly)\s+/i.test(text)) {
		text = text.replace(/^(please|can you|could you|kindly)\s+/i, "").trim()
	}
	if (text.length <= 48) return text
	const cut = text.slice(0, 48)
	const lastSpace = cut.lastIndexOf(" ")
	return `${(lastSpace > 24 ? cut.slice(0, lastSpace) : cut).trim()}…`
}

// Accurate, work-based auto-title: invoice ID + corridor (+ verdict status) of the
// case actually attached to the prompt; cleaned first-prompt excerpt when no case.
function deriveConversationTitle(
	prompt: string,
	caseId: string | undefined,
	casesMap: Record<string, CaseStreamEntry>,
	caseOrder: string[],
): string {
	const entry =
		(caseId ? casesMap[caseId] : undefined) ??
		(caseOrder.length === 1 ? casesMap[caseOrder[0]] : undefined)
	if (entry) {
		const invoiceFromTitle = entry.title?.match(/\(([^()\s]{2,40})\)/)?.[1]
		const invoiceId = entry.terms?.invoiceId || entry.verdict?.invoiceId || invoiceFromTitle || entry.caseId
		const parts = [invoiceId]
		if (entry.corridor && entry.corridor.length <= 24) parts.push(entry.corridor)
		const statusLabel = entry.verdict?.status ? CASE_STATUS_LABELS[entry.verdict.status] : undefined
		if (statusLabel) parts.push(statusLabel)
		while (parts.length > 1 && parts.join(" · ").length > 56) parts.pop()
		return parts.join(" · ").slice(0, 56)
	}
	return cleanPromptTitle(prompt) || "New chat"
}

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
	const [activeConversationId, setActiveConversationId] = useState<string | null>(null)
	const [activeConversationTitle, setActiveConversationTitle] = useState("")
	const [turns, setTurns] = useState<ConversationTurn[]>([])
	const [checkpoint, setCheckpoint] = useState<{ id: string; partialContent: string; viewMode: string } | null>(null)
	const checkpointIdRef = useRef<string>("")
	const streamOutputModeRef = useRef<"openui" | "chat">("openui")
	const [historyOpen, setHistoryOpen] = useState(false)
	const [conversations, setConversations] = useState<ConversationListItem[]>([])
	const [renamingId, setRenamingId] = useState<string | null>(null)
	const [renameText, setRenameText] = useState("")
	const [historyClosing, setHistoryClosing] = useState(false)
	const abortRef = useRef<AbortController | null>(null)
	const autoStartedRef = useRef(false)
	const modeBarRef = useRef<HTMLDivElement>(null)
	const modeButtonRefs = useRef<Partial<Record<string, HTMLButtonElement | null>>>({})
	const [modeThumb, setModeThumb] = useState<{ left: number; width: number } | null>(null)
	const workContextRef = useRef({ casesMap, caseOrder, activeCaseId, selectedCaseId })
	workContextRef.current = { casesMap, caseOrder, activeCaseId, selectedCaseId }
	const activeTitleRef = useRef("")
	const manualTitleIdsRef = useRef<Set<string>>(new Set())
	const autoTitleByIdRef = useRef<Map<string, string>>(new Map())

	useEffect(() => {
		activeTitleRef.current = activeConversationTitle
	}, [activeConversationTitle])

	useEffect(() => {
		const measure = () => {
			const active = modeButtonRefs.current[viewMode]
			const bar = modeBarRef.current
			if (!active || !bar) return
			const barRect = bar.getBoundingClientRect()
			const btnRect = active.getBoundingClientRect()
			setModeThumb({ left: btnRect.left - barRect.left, width: btnRect.width })
		}
		measure()
		const raf = requestAnimationFrame(measure)
		window.addEventListener("resize", measure)
		return () => {
			cancelAnimationFrame(raf)
			window.removeEventListener("resize", measure)
		}
	}, [viewMode])

	// Load a saved conversation thread from the server and show its finished turns.
	const loadThread = useCallback(async (id: string) => {
		try {
			const res = await fetch(`/api/openui/conversations/${encodeURIComponent(id)}`, { cache: "no-store" })
			if (!res.ok) return false
			const data = (await res.json()) as {
				conversation?: { title?: string }
				messages?: Array<{ id: string; role: string; content: string; viewMode?: string; caseId?: string | null; createdAt?: string }>
				checkpoint?: { id: string; partialContent: string; viewMode?: string } | null
			}
			const paired: ConversationTurn[] = []
			let pending: ConversationTurn | null = null
			for (const m of data.messages ?? []) {
				if (m.role === "user") {
					if (pending) paired.push(pending)
					pending = { id: m.id, userText: m.content, caseId: m.caseId ?? null, viewMode: m.viewMode ?? "ui", assistantText: "", createdAt: m.createdAt ?? "" }
				} else if (pending) {
					pending.assistantText = m.content
					pending.viewMode = m.viewMode ?? pending.viewMode
					paired.push(pending)
					pending = null
				} else {
					paired.push({ id: m.id, userText: "", caseId: m.caseId ?? null, viewMode: m.viewMode ?? "ui", assistantText: m.content, createdAt: m.createdAt ?? "" })
				}
			}
			if (pending) paired.push(pending)
			setTurns(paired)
			setCheckpoint(data.checkpoint?.partialContent?.trim() ? { id: data.checkpoint.id, partialContent: data.checkpoint.partialContent, viewMode: data.checkpoint.viewMode ?? "ui" } : null)
			checkpointIdRef.current = data.checkpoint?.id ?? ""
			setActiveConversationTitle(data.conversation?.title ?? "")
			setOpenuiResponse("")
			setRawText("")
			setThinkingText("")
			setPrompt("")
			setError(null)
			return true
		} catch {
			return false
		}
	}, [])

	const loadConversations = useCallback(async () => {
		try {
			const res = await fetch("/api/openui/conversations", { cache: "no-store" })
			if (!res.ok) return
			const data = (await res.json()) as { conversations?: ConversationListItem[] }
			setConversations(data.conversations ?? [])
		} catch {}
	}, [])

	useEffect(() => {
		if (historyOpen) void loadConversations()
	}, [historyOpen, activeConversationId, loadConversations])

	useEffect(() => {
		try {
			const savedId = window.localStorage.getItem(ACTIVE_CONVERSATION_KEY)
			if (savedId) {
				setActiveConversationId(savedId)
				void loadThread(savedId)
			}
		} catch {}
		const onOpenConversation = (event: Event) => {
			const id = (event as CustomEvent<{ id?: string }>).detail?.id
			if (!id) return
			setActiveConversationId(id)
			try {
				window.localStorage.setItem(ACTIVE_CONVERSATION_KEY, id)
			} catch {}
			void loadThread(id)
		}
		window.addEventListener("corridor-openui-conversation", onOpenConversation)
		return () => window.removeEventListener("corridor-openui-conversation", onOpenConversation)
	}, [loadThread])

	useEffect(() => {
		const saved = readCachedState()
		if (saved) {
			if (saved.prompt) setPrompt(saved.prompt)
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
			streamOutputModeRef.current = outputMode

			// Ensure every prompt belongs to a saved conversation (created on first send).
			let convId = activeConversationId
			const sendContext = workContextRef.current
			const titleBeforeSend = activeTitleRef.current
			const derivedTitleAtSend = deriveConversationTitle(
				nextPrompt,
				overrideCaseId ?? sendContext.selectedCaseId ?? sendContext.activeCaseId ?? undefined,
				sendContext.casesMap,
				sendContext.caseOrder,
			)
			let createdNow = false
			let resolvedCaseIdAtMeta = ""
			if (!convId) {
				try {
					const cres = await fetch("/api/openui/conversations", {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ title: derivedTitleAtSend }),
					})
					if (cres.ok) {
						const cdata = (await cres.json()) as { conversation?: { id: string; title?: string } }
						convId = cdata.conversation?.id ?? null
						if (convId) {
							createdNow = true
							autoTitleByIdRef.current.set(convId, cdata.conversation?.title ?? derivedTitleAtSend)
							setActiveConversationId(convId)
							setActiveConversationTitle(cdata.conversation?.title ?? derivedTitleAtSend)
							try {
								window.localStorage.setItem(ACTIVE_CONVERSATION_KEY, convId)
							} catch {}
						}
					}
				} catch {}
			}

			// Auto-name only placeholder/new conversations — never a manual rename.
			const mayAutoRename = (id: string | null) =>
				!!id &&
				!manualTitleIdsRef.current.has(id) &&
				(createdNow ||
					titleBeforeSend === "New chat" ||
					titleBeforeSend === derivedTitleAtSend ||
					autoTitleByIdRef.current.get(id) === titleBeforeSend)
			const applyAutoTitle = (id: string, title: string) => {
				if (!title || title === "New chat") return
				autoTitleByIdRef.current.set(id, title)
				setActiveConversationTitle(title)
				setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title } : c)))
				void fetch(`/api/openui/conversations/${encodeURIComponent(id)}`, {
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ title }),
				}).catch(() => {})
			}
			if (convId && !createdNow && titleBeforeSend === "New chat" && mayAutoRename(convId)) {
				applyAutoTitle(convId, derivedTitleAtSend)
			}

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
						conversationId: convId || undefined,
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
									checkpointId?: string
							  }
							| { type: "error"; message: string }
							| { type: "thinking"; text: string }
							| { type: "chat_delta"; text: string }
							| { type: "replace"; text: string }
							| { type: "delta"; text: string }
							| { type: "done" }
						if (evt.type === "meta") {
							setResolvedCaseId(evt.caseId)
							resolvedCaseIdAtMeta = evt.caseId
							if (evt.checkpointId) checkpointIdRef.current = evt.checkpointId
							const ctxNow = workContextRef.current
							const refinedTitle = deriveConversationTitle(nextPrompt, evt.caseId, ctxNow.casesMap, ctxNow.caseOrder)
							const autoTitleNow = createdNow ? derivedTitleAtSend : titleBeforeSend
							if (convId && mayAutoRename(convId) && refinedTitle !== autoTitleNow) {
								applyAutoTitle(convId, refinedTitle)
							}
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
				if (convId && !controller.signal.aborted) {
					await loadThread(convId)
					if (mayAutoRename(convId)) {
						const ctxDone = workContextRef.current
						const refinedAfterDone = deriveConversationTitle(
							nextPrompt,
							resolvedCaseIdAtMeta || undefined,
							ctxDone.casesMap,
							ctxDone.caseOrder,
						)
						const autoTitleAfterDone = createdNow ? derivedTitleAtSend : titleBeforeSend
						if (refinedAfterDone !== autoTitleAfterDone) applyAutoTitle(convId, refinedAfterDone)
					}
				}
			} catch (err) {
				if ((err as { name?: string })?.name === "AbortError") return
				setError(err instanceof Error ? err.message : String(err))
			} finally {
				setIsStreaming(false)
			}
		},
		[selectedCaseId, activeConversationId, loadThread],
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

	const handleStop = () => {
		const partial = streamOutputModeRef.current === "chat" ? rawText : openuiResponse
		const convId = activeConversationId
		const cpId = checkpointIdRef.current
		abortRef.current?.abort()
		if (convId && cpId && partial.trim()) {
			const viewModeForSave = streamOutputModeRef.current === "chat" ? "raw" : "ui"
			setCheckpoint({ id: cpId, partialContent: partial, viewMode: viewModeForSave })
			void fetch(`/api/openui/conversations/${encodeURIComponent(convId)}/checkpoint`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ checkpointId: cpId, partialContent: partial, status: "interrupted", viewMode: viewModeForSave, caseId: selectedCaseId || undefined }),
			}).catch(() => {})
		}
	}

	const handleContinue = () => {
		if (checkpoint?.partialContent) {
			if (checkpoint.viewMode === "raw" || checkpoint.viewMode === "chat") {
				setViewMode("raw")
				setRawText(checkpoint.partialContent)
			} else {
				setViewMode("ui")
				setOpenuiResponse(checkpoint.partialContent)
			}
			setShowThinking(true)
		}
		void runStream("Continue exactly where you left off. Complete the previous response from the saved checkpoint and return the complete finished result.")
	}

	const closeHistory = () => {
		if (!historyOpen || historyClosing) return
		const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
		if (reduced) {
			setHistoryOpen(false)
			return
		}
		setHistoryClosing(true)
		window.setTimeout(() => {
			setHistoryOpen(false)
			setHistoryClosing(false)
		}, 300)
	}

	const handleNewChat = useCallback(async () => {
		abortRef.current?.abort()
		const ctx = workContextRef.current
		const initialTitle = deriveConversationTitle(
			"",
			ctx.selectedCaseId || ctx.activeCaseId || undefined,
			ctx.casesMap,
			ctx.caseOrder,
		)
		let newId: string | null = null
		try {
			const res = await fetch("/api/openui/conversations", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ title: initialTitle }),
			})
			if (res.ok) {
				const data = (await res.json()) as { conversation?: { id: string; title?: string } }
				newId = data.conversation?.id ?? null
				if (newId) {
					autoTitleByIdRef.current.set(newId, data.conversation?.title ?? initialTitle)
					setActiveConversationTitle(data.conversation?.title ?? initialTitle)
					try {
						window.localStorage.setItem(ACTIVE_CONVERSATION_KEY, newId)
					} catch {}
				}
			}
		} catch {}
		setActiveConversationId(newId)
		setTurns([])
		setPrompt("")
		setOpenuiResponse("")
		setRawText("")
		setThinkingText("")
		setError(null)
		setResolvedCaseId("")
	}, [])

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

	const openuiToolProvider: Record<string, (args: Record<string, unknown>) => Promise<unknown>> = {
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
	}

	const commitRename = async (id: string) => {
		const title = renameText.trim()
		setRenamingId(null)
		if (!title) return
		try {
			const res = await fetch(`/api/openui/conversations/${encodeURIComponent(id)}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ title }),
			})
			if (res.ok) {
				manualTitleIdsRef.current.add(id)
				autoTitleByIdRef.current.delete(id)
				setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title } : c)))
				if (id === activeConversationId) setActiveConversationTitle(title)
			}
		} catch {}
	}

	const setConversationArchived = async (c: ConversationListItem, archived: boolean) => {
		try {
			const res = await fetch(`/api/openui/conversations/${encodeURIComponent(c.id)}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ archived }),
			})
			if (res.ok) {
				setConversations((prev) =>
					prev.map((x) => (x.id === c.id ? { ...x, archived, archivedAt: archived ? new Date().toISOString() : null } : x)),
				)
			}
		} catch {}
	}

	const deleteConversation = async (c: ConversationListItem) => {
		if (!window.confirm(`Delete "${c.title}" permanently? This cannot be undone.`)) return
		try {
			const res = await fetch(`/api/openui/conversations/${encodeURIComponent(c.id)}`, { method: "DELETE" })
			if (!res.ok) return
		} catch {
			return
		}
		setConversations((prev) => prev.filter((x) => x.id !== c.id))
		if (c.id === activeConversationId) {
			setActiveConversationId(null)
			setActiveConversationTitle("")
			setTurns([])
			setOpenuiResponse("")
			setRawText("")
			setThinkingText("")
			setPrompt("")
			setCheckpoint(null)
			checkpointIdRef.current = ""
			try {
				window.localStorage.removeItem(ACTIVE_CONVERSATION_KEY)
			} catch {}
		}
	}

	const archivedConversations = conversations
		.filter((c) => c.archived)
		.sort((x, y) => (y.archivedAt ?? "").localeCompare(x.archivedAt ?? ""))

	const renderConversationRow = (c: ConversationListItem, archived: boolean) => (
		<div
			key={c.id}
			className={cn(
				"flex w-full items-center gap-1 rounded-lg border px-2.5 py-2 transition-colors",
				c.id === activeConversationId
					? "border-[#75e4c7] bg-[#0d2725]"
					: "border-[#1c2a33] bg-[#080d12] hover:border-[#2e4856]",
			)}
		>
			{renamingId === c.id ? (
				<>
					<input
						autoFocus
						value={renameText}
						onChange={(e) => setRenameText(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === "Enter") void commitRename(c.id)
							else if (e.key === "Escape") setRenamingId(null)
						}}
						onBlur={() => void commitRename(c.id)}
						aria-label="Conversation title"
						className="min-w-0 flex-1 rounded-md border border-[#2e4856] bg-[#080d12] px-2 py-1 text-[11px] text-[#e3edef] outline-none focus:border-[#75e4c7]"
					/>
					<button
						type="button"
						onClick={() => void commitRename(c.id)}
						aria-label="Save name"
						title="Save name"
						className="shrink-0 rounded-md p-1 text-[#75e4c7] transition-colors hover:bg-[#101820]"
					>
						<Check className="h-3 w-3" />
					</button>
				</>
			) : (
				<>
					<button
						type="button"
						onClick={() => {
							setActiveConversationId(c.id)
							try {
								window.localStorage.setItem(ACTIVE_CONVERSATION_KEY, c.id)
							} catch {}
							void loadThread(c.id)
						}}
						className="min-w-0 flex-1 text-left"
					>
						<span className="block truncate text-[11px] font-bold text-[#e3edef]">{c.title}</span>
						<span className="mt-0.5 block text-[9.5px] text-[#81949a]">
							{c.messageCount} messages · {new Date(c.updatedAt).toLocaleString()}
						</span>
					</button>
					<span className="flex shrink-0 items-center gap-0.5">
						<button
							type="button"
							onClick={() => {
								setRenameText(c.title)
								setRenamingId(c.id)
							}}
							aria-label="Rename conversation"
							title="Rename"
							className="rounded-md p-1 text-[#81949a] transition-colors hover:bg-[#101820] hover:text-white"
						>
							<Pencil className="h-3 w-3" />
						</button>
						{archived ? (
							<button
								type="button"
								onClick={() => void setConversationArchived(c, false)}
								aria-label="Restore to history"
								title="Restore to history"
								className="rounded-md p-1 text-[#81949a] transition-colors hover:bg-[#101820] hover:text-white"
							>
								<ArchiveRestore className="h-3 w-3" />
							</button>
						) : (
							<button
								type="button"
								onClick={() => void setConversationArchived(c, true)}
								aria-label="Archive conversation"
								title="Archive"
								className="rounded-md p-1 text-[#81949a] transition-colors hover:bg-[#101820] hover:text-white"
							>
								<Archive className="h-3 w-3" />
							</button>
						)}
						<button
							type="button"
							onClick={() => void deleteConversation(c)}
							aria-label="Delete permanently"
							title="Delete permanently"
							className="rounded-md p-1 text-[#81949a] transition-colors hover:bg-[#101820] hover:text-red-300"
						>
							<Trash2 className="h-3 w-3" />
						</button>
					</span>
				</>
			)}
		</div>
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
		<div className="flex h-full w-full gap-4">
			{(historyOpen || historyClosing) && (
				<aside
					className={cn(
						"flex w-72 max-w-[85vw] shrink-0 flex-col overflow-hidden rounded-2xl border border-[#1c2a33] bg-[#0b1218] shadow-xl max-md:w-60",
						historyClosing
							? "motion-safe:animate-[history-drawer-out_.3s_ease-in]"
							: "motion-safe:animate-[history-drawer-in_.3s_ease-out]",
					)}
				>
					<div className="flex shrink-0 items-center gap-1.5 px-3 pt-3 text-[11px] font-bold uppercase tracking-[0.12em] text-[#a8bcc3]">
						<History className="h-3.5 w-3.5 text-[#75e4c7]" />
						History
						<button
							type="button"
							onClick={closeHistory}
							aria-label="Close history"
							className="ml-auto rounded-md p-1 text-[#81949a] transition-colors hover:bg-[#101820] hover:text-white"
						>
							<X className="h-3.5 w-3.5" />
						</button>
					</div>
					<button
						type="button"
						onClick={() => void handleNewChat()}
						className="mx-3 mt-3 flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-500"
					>
						<Plus className="h-3.5 w-3.5" />
						New chat
					</button>
					<div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 pb-3">
					{conversations.length === 0 ? (
						<p className="text-[11px] leading-relaxed text-[#81949a]">No saved conversations yet. Ask anything and it will be saved here.</p>
					) : (
						<>
							{(["Today", "Previous 7 days", "Older than a week"] as const).map((label) => {
								const items = conversations.filter((c) => !c.archived && groupConversationLabel(c.updatedAt) === label)
								if (items.length === 0) return null
								return (
									<div key={label} className="space-y-1.5">
										<div className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#81949a]">{label}</div>
										{items.map((c) => renderConversationRow(c, false))}
									</div>
								)
							})}
							{archivedConversations.length > 0 && (
								<div className="space-y-1.5">
									<div className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#81949a]">Archived</div>
									{archivedConversations.map((c) => renderConversationRow(c, true))}
								</div>
							)}
						</>
					)}
					</div>
				</aside>
			)}
			<div className="min-w-0 flex-1 overflow-y-auto">
			<div className={cn("w-full space-y-4 pb-3", !(historyOpen || historyClosing) && "mx-auto max-w-6xl")}>
			{/* Hero Header */}
			<div className="sticky top-3 z-[4] rounded-2xl border border-[#225b51]/60 bg-gradient-to-r from-[#0a1c1b] via-[#0c151d] to-[#1a130b] p-5 shadow-xl">
				{/* Composer inside banner: writing area on top, controls in the bottom row */}
				<div>
					<form
						onSubmit={(e) => {
							e.preventDefault()
							void runStream(prompt, undefined, undefined, viewMode === "raw" ? "chat" : "openui")
						}}
					>
						<textarea
							value={prompt}
							onChange={(e) => setPrompt(e.target.value)}
							onKeyDown={(e) => {
								if (e.key === "Enter" && !e.shiftKey) {
									e.preventDefault()
									e.currentTarget.form?.requestSubmit()
								}
							}}
							placeholder="Ask anything about the selected case or loaded cases..."
							rows={2}
							className="min-h-[52px] w-full resize-none rounded-lg border border-[#243642] bg-[#080d12] px-3 py-2.5 text-sm text-white placeholder:text-[#667c85] focus:border-[#75e4c7] focus:outline-none"
						/>
						<div className="mt-3 flex flex-wrap items-center justify-between gap-2">
							<div className="flex items-center gap-2">
								<button
									type="button"
									onClick={() => (historyOpen ? closeHistory() : setHistoryOpen(true))}
									aria-pressed={historyOpen}
									aria-label="Conversation history"
									title="Conversation history"
									className={cn(
										"inline-flex h-9 shrink-0 items-center justify-center rounded-lg border px-2.5 transition-colors",
										historyOpen
											? "border-[#75e4c7] bg-[#0d2725] text-[#75e4c7]"
											: "border-[#243642] bg-[#080d12] text-[#c7d3d6] hover:border-[#75e4c7] hover:text-white",
									)}
								>
									<History className="h-3.5 w-3.5" />
								</button>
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
							</div>
							<div className="flex flex-wrap items-center gap-2">
								<div ref={modeBarRef} className="relative flex items-center rounded-xl border border-[#1f303a] bg-[#080d12] p-1">
									<span
										aria-hidden="true"
										className={cn(
											"absolute top-1 bottom-1 rounded-lg motion-safe:transition-all motion-safe:duration-300 motion-safe:ease-out",
											viewMode === "ui" && "bg-[#0d2725]",
											viewMode === "raw" && "bg-[#2c2111]",
											viewMode === "source" && "bg-[#14232e]",
										)}
										style={modeThumb ? { left: modeThumb.left, width: modeThumb.width, opacity: 1 } : { opacity: 0 }}
									/>
									<button
										type="button"
										ref={(el) => {
											modeButtonRefs.current.ui = el
										}}
										onClick={() => setViewMode("ui")}
										className={cn(
											"relative z-10 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors",
											viewMode === "ui" ? "text-[#75e4c7]" : "text-[#80969e] hover:text-white",
										)}
									>
										<Zap className="h-3.5 w-3.5" />
										Live UI
									</button>
									<button
										type="button"
										ref={(el) => {
											modeButtonRefs.current.raw = el
										}}
										onClick={() => {
											setViewMode("raw")
											if (!chatLiveStreamed) {
												void runStream(prompt, undefined, selectedCaseId || undefined, "chat")
											}
										}}
										className={cn(
											"relative z-10 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors",
											viewMode === "raw" ? "text-[#f0c77f]" : "text-[#80969e] hover:text-white",
										)}
									>
										<MessageSquareText className="h-3.5 w-3.5" />
										Typical Chat
									</button>
									<button
										type="button"
										ref={(el) => {
											modeButtonRefs.current.source = el
										}}
										onClick={() => setViewMode("source")}
										className={cn(
											"relative z-10 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors",
											viewMode === "source" ? "text-[#c7d3d6]" : "text-[#80969e] hover:text-white",
										)}
									>
										<Code2 className="h-3.5 w-3.5" />
										OpenUI Lang
									</button>
								</div>
						{isStreaming ? (
							<button
								type="button"
								onClick={handleStop}
								aria-label="Stop generating"
								title="Stop generating"
								className="relative inline-flex h-9 items-center justify-center gap-1.5 overflow-hidden rounded-lg bg-red-600 px-3.5 text-xs font-bold text-white transition-colors hover:bg-red-500"
							>
								<Square className="h-3 w-3 fill-current" />
							</button>
						) : prompt.trim() ? (
							<button
								type="submit"
								aria-label={viewMode === "raw" ? "Stream Chat" : "Stream UI"}
								className="relative inline-flex h-9 items-center justify-center gap-1.5 overflow-hidden rounded-lg bg-emerald-600 px-3.5 text-xs font-bold text-white transition-colors hover:bg-emerald-500"
							>
								<Send className="h-3.5 w-3.5" />
							</button>
						) : (
							<button
								type="button"
								onClick={handleContinue}
								disabled={!checkpoint?.partialContent.trim()}
								aria-label="Continue from checkpoint"
								title={checkpoint?.partialContent.trim() ? "Continue from checkpoint" : "Type a prompt to send"}
								className="relative inline-flex h-9 items-center justify-center gap-1.5 overflow-hidden rounded-lg bg-emerald-600 px-3.5 text-xs font-bold text-white transition-colors hover:bg-emerald-500 disabled:opacity-60"
							>
								<Play className="h-3.5 w-3.5" />
							</button>
						)}
							</div>
						</div>
					</form>
				</div>
			</div>

			{/* Saved conversation thread: finished turns never disappear */}
			{turns.length > 0 && (
				<div className="space-y-4">
					{activeConversationTitle && <div className="text-[11px] font-bold text-[#81949a]">{activeConversationTitle}</div>}
					{turns.map((turn) => (
						<div key={turn.id} className="space-y-2">
							{turn.userText && (
								<div className="flex justify-end">
									<div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-[#0d2725] px-3.5 py-2.5 text-xs leading-relaxed text-[#c7d3d6]">
										{turn.userText}
										{turn.caseId && <div className="mt-1 font-mono text-[9px] text-[#75e4c7]">{turn.caseId}</div>}
									</div>
								</div>
							)}
							<div>
								<div className="mb-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#81949a]">
									Assistant{turn.createdAt ? ` · ${new Date(turn.createdAt).toLocaleString()}` : ""}
								</div>
								{turn.assistantText ? (
									turn.viewMode === "raw" ? (
										<MarkdownContent markdown={turn.assistantText} />
									) : turn.viewMode === "source" ? (
										<pre className="max-h-64 overflow-auto rounded-xl border border-[#1c2a33] bg-[#060a0e] p-3 font-mono text-[10px] leading-relaxed text-[#a8bcc3]">{turn.assistantText}</pre>
									) : (
										<Renderer
											library={corridorOpenUILibrary}
											toolProvider={openuiToolProvider}
											response={turn.assistantText}
											isStreaming={false}
											onAction={(evt) => {
												void handleOpenUIAction(evt)
											}}
										/>
									)
								) : (
									<p className="text-[11px] text-[#81949a]">No response was saved for this message.</p>
								)}
							</div>
						</div>
					))}
				</div>
			)}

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
										{isStreaming ? (
											<WaveSpinner
												pattern="square4x4"
												dotShape="rounded"
												size="xs"
												color="emerald"
												animation="ripple"
												duration={0.9}
												aria-label="Model thinking"
											/>
										) : (
											<span className="h-2 w-2 rounded-full bg-[#75e4c7]" />
										)}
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
							toolProvider={openuiToolProvider}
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
									<WaveSpinner
										pattern="square4x4"
										dotShape="rounded"
										size="xs"
										color="warning"
										animation="horizontal"
										duration={0.9}
										aria-label="Model thinking"
									/>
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
			</div>
		</div>
	)
}
