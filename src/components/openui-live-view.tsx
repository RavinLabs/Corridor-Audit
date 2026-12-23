"use client"

import React, { useCallback, useEffect, useRef, useState } from "react"
import {
	ArrowDown,
	Archive,
	ArchiveRestore,
	Check,
	History,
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
	const [openuiResponse, setOpenuiResponse] = useState<string>("")
	const [thinkingText, setThinkingText] = useState<string>("")
	const [showThinking, setShowThinking] = useState<boolean>(false)
	const thinkingEndRef = useRef<HTMLDivElement | null>(null)
	const [resolvedCaseId, setResolvedCaseId] = useState<string>("")
	const [isStreaming, setIsStreaming] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const actionLog = externalActionLog
	const setActionLog = setExternalActionLog
	const [flaggedCount, setFlaggedCount] = useState(0)
	const [activeConversationId, setActiveConversationId] = useState<string | null>(null)
	const [activeConversationTitle, setActiveConversationTitle] = useState("")
	const [turns, setTurns] = useState<ConversationTurn[]>([])
	const conversationScrollRef = useRef<HTMLDivElement | null>(null)
	const conversationContentRef = useRef<HTMLDivElement | null>(null)
	const followConversationRef = useRef(true)
	const [showJumpToLatest, setShowJumpToLatest] = useState(false)
	const [checkpoint, setCheckpoint] = useState<{ id: string; partialContent: string; viewMode: string } | null>(null)
	const checkpointIdRef = useRef<string>("")
	const streamCheckpointIdRef = useRef<string>("")
	const [historyOpen, setHistoryOpen] = useState(false)
	const [conversations, setConversations] = useState<ConversationListItem[]>([])
	const [renamingId, setRenamingId] = useState<string | null>(null)
	const [renameText, setRenameText] = useState("")
	const [historyClosing, setHistoryClosing] = useState(false)
	const abortRef = useRef<AbortController | null>(null)
	const activeConversationIdRef = useRef<string | null>(activeConversationId)
	const localStreamConversationIdRef = useRef<string | null>(null)
	const threadLoadRevisionRef = useRef(0)
	const messageCountByConversationRef = useRef(new Map<string, number>())
	const optimisticTurnRef = useRef<{ conversationId: string; turn: ConversationTurn; baselineMessageCount: number } | null>(null)
	useEffect(() => { activeConversationIdRef.current = activeConversationId }, [activeConversationId])
	const workContextRef = useRef({ casesMap, caseOrder, activeCaseId, selectedCaseId })
	workContextRef.current = { casesMap, caseOrder, activeCaseId, selectedCaseId }
	const activeTitleRef = useRef("")
	const manualTitleIdsRef = useRef<Set<string>>(new Set())
	const autoTitleByIdRef = useRef<Map<string, string>>(new Map())
	const showActiveStream = !isStreaming || localStreamConversationIdRef.current === activeConversationId

	useEffect(() => {
		const node = conversationScrollRef.current
		if (!node) return
		const onScroll = () => {
			const distanceFromBottom = Math.max(0, node.scrollHeight - node.clientHeight - node.scrollTop)
			const shouldFollow = distanceFromBottom <= 36
			followConversationRef.current = shouldFollow
			setShowJumpToLatest(!shouldFollow)
		}
		node.addEventListener("scroll", onScroll, { passive: true })
		const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
			if (followConversationRef.current && node.clientHeight > 0) node.scrollTop = node.scrollHeight
		})
		resizeObserver?.observe(node)
		if (conversationContentRef.current) resizeObserver?.observe(conversationContentRef.current)
		return () => {
			node.removeEventListener("scroll", onScroll)
			resizeObserver?.disconnect()
		}
	}, [])

	useEffect(() => {
		followConversationRef.current = true
		setShowJumpToLatest(false)
	}, [activeConversationId])

	useEffect(() => {
		const node = conversationScrollRef.current
		if (followConversationRef.current && node && node.clientHeight > 0) node.scrollTop = node.scrollHeight
	}, [activeConversationId, isStreaming, openuiResponse, showThinking, thinkingText, turns])

	useEffect(() => {
		activeTitleRef.current = activeConversationTitle
	}, [activeConversationTitle])

	// Load a saved conversation thread from the server and show its finished turns.
	const loadThread = useCallback(async (id: string) => {
		if (activeConversationIdRef.current !== id) return false
		const revision = ++threadLoadRevisionRef.current
		try {
			const res = await fetch(`/api/openui/conversations/${encodeURIComponent(id)}`, { cache: "no-store" })
			if (!res.ok) {
				if (res.status === 404 && activeConversationIdRef.current === id) {
					activeConversationIdRef.current = null
					setActiveConversationId(null)
					setActiveConversationTitle("")
					setTurns([])
					setCheckpoint(null)
					checkpointIdRef.current = ""
					try {
						window.localStorage.removeItem(ACTIVE_CONVERSATION_KEY)
					} catch {}
				}
				return false
			}
			const data = (await res.json()) as {
				conversation?: { title?: string }
				messages?: Array<{ id: string; role: string; content: string; viewMode?: string; caseId?: string | null; createdAt?: string }>
				checkpoint?: { id: string; partialContent: string; viewMode?: string; status?: string } | null
			}
			const messages = data.messages ?? []
			const paired: ConversationTurn[] = []
			let pending: ConversationTurn | null = null
			for (const m of messages) {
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
			if (pending) {
				// Show saved partial output after navigation or reload, including a stream
				// that was interrupted when the page closed.
				if (localStreamConversationIdRef.current !== id && data.checkpoint?.partialContent.trim()) {
					pending.assistantText = data.checkpoint.partialContent
					const checkpointMode = data.checkpoint.viewMode ?? pending.viewMode
					pending.viewMode = checkpointMode === "chat" ? "raw" : checkpointMode === "openui" ? "ui" : checkpointMode
				}
				paired.push(pending)
			}
			const optimisticTurn = optimisticTurnRef.current
			if (optimisticTurn?.conversationId === id) {
				const sentAt = Date.parse(optimisticTurn.turn.createdAt)
				const persisted = messages.slice(optimisticTurn.baselineMessageCount).some((message) => {
					if (message.role !== "user" || message.content !== optimisticTurn.turn.userText) return false
					const messageTime = Date.parse(message.createdAt ?? "")
					return !Number.isFinite(messageTime) || !Number.isFinite(sentAt) || messageTime >= sentAt - 10_000
				})
				if (persisted) optimisticTurnRef.current = null
				else paired.push(optimisticTurn.turn)
			}
			if (revision !== threadLoadRevisionRef.current || activeConversationIdRef.current !== id) return false
			messageCountByConversationRef.current.set(id, messages.length)
			setTurns(paired)
			setCheckpoint(data.checkpoint?.partialContent?.trim() ? { id: data.checkpoint.id, partialContent: data.checkpoint.partialContent, viewMode: data.checkpoint.viewMode ?? "ui" } : null)
			checkpointIdRef.current = data.checkpoint?.id ?? ""
			setActiveConversationTitle(data.conversation?.title ?? "")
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

	// Keep the active transcript current while idle, streaming, or hidden behind
	// another workspace view. Refresh the history list while its drawer is open.
	useEffect(() => {
		if (!activeConversationId) return
		const timer = window.setInterval(() => {
			void loadThread(activeConversationId)
			if (historyOpen) void loadConversations()
		}, 1500)
		return () => window.clearInterval(timer)
	}, [activeConversationId, historyOpen, loadConversations, loadThread])

	useEffect(() => {
		try {
			const savedId = window.localStorage.getItem(ACTIVE_CONVERSATION_KEY)
			if (savedId) {
				activeConversationIdRef.current = savedId
				setActiveConversationId(savedId)
				void loadThread(savedId)
			}
		} catch {}
		const onOpenConversation = (event: Event) => {
			const id = (event as CustomEvent<{ id?: string }>).detail?.id
			if (!id) return
			activeConversationIdRef.current = id
			setActiveConversationId(id)
			setError(null)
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
			// Stream output is persisted with the conversation/checkpoint on the server.
			// Rehydrating it from sessionStorage can attach an old response to another chat.
			setOpenuiResponse("")
			setThinkingText("")
			setShowThinking(false)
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
			flaggedCount,
			actionLog,
		})
	}, [
		prompt,
		selectedCaseId,
		resolvedCaseId,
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
		) => {
			if (abortRef.current && !abortRef.current.signal.aborted) {
				setError("A response is already running. Stop it or wait for it to finish before sending another question.")
				return
			}
			const controller = new AbortController()
			abortRef.current = controller
			streamCheckpointIdRef.current = ""
			followConversationRef.current = true
			setShowJumpToLatest(false)
			setPrompt((current) => current === nextPrompt ? "" : current)
			const optimisticTurn: ConversationTurn = {
				id: `pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
				userText: nextPrompt,
				caseId: overrideCaseId !== undefined ? overrideCaseId || null : selectedCaseId || null,
				viewMode: "ui",
				assistantText: "",
				createdAt: new Date().toISOString(),
			}
			const appendOptimisticTurn = (conversationId: string) => {
				optimisticTurnRef.current = {
					conversationId,
					turn: optimisticTurn,
					baselineMessageCount: messageCountByConversationRef.current.get(conversationId) ?? 0,
				}
				setTurns((previous) => [...previous, optimisticTurn])
			}

			// Ensure every prompt belongs to a saved conversation (created on first send).
			let convId = activeConversationId
			if (convId) appendOptimisticTurn(convId)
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
							activeConversationIdRef.current = convId
							setActiveConversationTitle(cdata.conversation?.title ?? derivedTitleAtSend)
							appendOptimisticTurn(convId)
							try {
								window.localStorage.setItem(ACTIVE_CONVERSATION_KEY, convId)
							} catch {}
						}
					}
				} catch {}
			}

			// Auto-name only placeholder/new conversations — never a manual rename.
			if (!convId) {
				setPrompt((current) => current || nextPrompt)
				setError("Could not save this conversation. Please try again.")
				if (abortRef.current === controller) abortRef.current = null
				return
			}
			localStreamConversationIdRef.current = convId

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
				if (activeConversationIdRef.current === id) setActiveConversationTitle(title)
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
			setOpenuiResponse("")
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
							| { type: "replace"; text: string }
							| { type: "delta"; text: string }
							| { type: "done" }
						if (evt.type === "meta") {
							if (activeConversationIdRef.current === convId) setResolvedCaseId(evt.caseId)
							resolvedCaseIdAtMeta = evt.caseId
							if (evt.checkpointId) {
								streamCheckpointIdRef.current = evt.checkpointId
								if (activeConversationIdRef.current === convId) checkpointIdRef.current = evt.checkpointId
							}
							const ctxNow = workContextRef.current
							const refinedTitle = deriveConversationTitle(nextPrompt, evt.caseId, ctxNow.casesMap, ctxNow.caseOrder)
							const autoTitleNow = createdNow ? derivedTitleAtSend : titleBeforeSend
							if (convId && mayAutoRename(convId) && refinedTitle !== autoTitleNow) {
								applyAutoTitle(convId, refinedTitle)
							}
						} else if (evt.type === "error") {
							if (activeConversationIdRef.current === convId) setError(evt.message)
						} else if (evt.type === "thinking") {
							thoughtAcc += evt.text
							if (activeConversationIdRef.current === convId) setThinkingText(thoughtAcc)
						} else if (evt.type === "replace") {
							acc = evt.text
							if (activeConversationIdRef.current === convId) setOpenuiResponse(acc)
						} else if (evt.type === "delta") {
							acc += evt.text
							if (activeConversationIdRef.current === convId) setOpenuiResponse(acc)
						} else if (evt.type === "done") {
							if (acc.trim() && activeConversationIdRef.current === convId) setShowThinking(false)
						}
					}
				}
				if (convId && !controller.signal.aborted && activeConversationIdRef.current === convId) {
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
				if (activeConversationIdRef.current === convId) setError(err instanceof Error ? err.message : String(err))
			} finally {
				if (abortRef.current === controller) {
					abortRef.current = null
					if (localStreamConversationIdRef.current === convId) localStreamConversationIdRef.current = null
					setIsStreaming(false)
					setOpenuiResponse("")
					setThinkingText("")
					setShowThinking(false)
					if (convId) void loadThread(convId)
					void loadConversations()
				}
			}
		},
		[selectedCaseId, activeConversationId, loadConversations, loadThread],
	)

	const handleStop = () => {
		const partial = openuiResponse
		const convId = localStreamConversationIdRef.current
		const cpId = streamCheckpointIdRef.current
		abortRef.current?.abort()
		if (convId && activeConversationIdRef.current === convId && cpId && partial.trim()) {
			const viewModeForSave = "ui"
			setCheckpoint({ id: cpId, partialContent: partial, viewMode: viewModeForSave })
			void fetch(`/api/openui/conversations/${encodeURIComponent(convId)}/checkpoint`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ checkpointId: cpId, partialContent: partial, status: "interrupted", viewMode: viewModeForSave, caseId: selectedCaseId || undefined }),
			}).then(() => loadThread(convId)).catch(() => {})
		}
	}

	const handleContinue = () => {
		if (checkpoint?.partialContent) {
			setOpenuiResponse(checkpoint.partialContent)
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
		if (!newId) {
			try {
				window.localStorage.removeItem(ACTIVE_CONVERSATION_KEY)
			} catch {}
		}
		activeConversationIdRef.current = newId
		setActiveConversationId(newId)
		setActiveConversationTitle(newId ? initialTitle : "")
		setTurns([])
		setPrompt("")
		if (!abortRef.current || abortRef.current.signal.aborted) {
			setOpenuiResponse("")
			setThinkingText("")
		}
		setCheckpoint(null)
		checkpointIdRef.current = ""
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
			activeConversationIdRef.current = null
			setActiveConversationId(null)
			setActiveConversationTitle("")
			setTurns([])
			setError(null)
			setOpenuiResponse("")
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
							activeConversationIdRef.current = c.id
							setError(null)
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
			<div className="relative min-h-0 min-w-0 flex-1">
			<div ref={conversationScrollRef} className="h-full min-h-0 min-w-0 overflow-y-auto overscroll-contain">
			<div ref={conversationContentRef} className={cn("w-full space-y-4 pb-3", !(historyOpen || historyClosing) && "mx-auto max-w-6xl")}>
			{/* Hero Header */}
			<div className="sticky top-0 z-[4] rounded-2xl border border-[#225b51]/60 bg-gradient-to-r from-[#0a1c1b] via-[#0c151d] to-[#1a130b] p-5 shadow-xl">
				{/* Composer inside banner: writing area on top, controls in the bottom row */}
				<div>
					<form
						onSubmit={(e) => {
							e.preventDefault()
							void runStream(prompt)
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
				<span className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#1f303a] bg-[#080d12] px-3 text-xs font-bold text-[#75e4c7]">
					<Zap className="h-3.5 w-3.5" />
					Live UI
				</span>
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
								aria-label="Stream UI"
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
									<p className="text-[11px] text-[#81949a]">
										{isStreaming && localStreamConversationIdRef.current === activeConversationId
											? "Waiting for the live response below..."
											: "No response was saved for this message."}
									</p>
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
			{showActiveStream && <div
				className="transition-all duration-300"
			>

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
								? "Building the Live UI..."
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
						<div className={cn("openui-live-surface", isStreaming && "openui-live-surface-streaming")}>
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
					</div>

			</div>}
			</div>
			</div>
			{showJumpToLatest && (
				<button
					type="button"
					aria-label="Jump to latest message"
					onClick={() => {
						const node = conversationScrollRef.current
						if (!node) return
						followConversationRef.current = true
						setShowJumpToLatest(false)
						node.scrollTop = node.scrollHeight
					}}
					className="absolute bottom-4 right-4 z-20 inline-flex items-center gap-1.5 rounded-full border border-[#35695e] bg-[#0d2725] px-3 py-2 text-[11px] font-semibold text-emerald-400 shadow-lg shadow-black/40 transition-colors hover:bg-[#12342e]"
				>
					<ArrowDown className="h-3.5 w-3.5" />
					Jump to latest
				</button>
			)}
			</div>
		</div>
	)
}
