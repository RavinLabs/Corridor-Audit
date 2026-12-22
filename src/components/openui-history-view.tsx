"use client"

import { useCallback, useEffect, useState } from "react"
import { ChevronRight, History, Plus, RefreshCw } from "lucide-react"

interface ConversationListItem {
	id: string
	title: string
	createdAt: string
	updatedAt: string
	messageCount: number
}

function groupLabel(updatedAt: string): "Today" | "Previous 7 days" | "Older than a week" {
	const t = new Date(updatedAt).getTime()
	const now = new Date()
	const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
	if (t >= startToday) return "Today"
	if (t >= startToday - 7 * 86_400_000) return "Previous 7 days"
	return "Older than a week"
}

export function OpenUIHistoryView({ onOpenConversation }: { onOpenConversation: (id: string) => void }) {
	const [conversations, setConversations] = useState<ConversationListItem[]>([])
	const [loading, setLoading] = useState(true)
	const [error, setError] = useState<string | null>(null)

	const load = useCallback(async () => {
		setLoading(true)
		try {
			const res = await fetch("/api/openui/conversations", { cache: "no-store" })
			if (!res.ok) throw new Error(`Failed to load history (${res.status})`)
			const data = (await res.json()) as { conversations?: ConversationListItem[] }
			setConversations(data.conversations ?? [])
			setError(null)
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e))
		} finally {
			setLoading(false)
		}
	}, [])

	useEffect(() => {
		void load()
	}, [load])

	const createNew = async () => {
		try {
			const res = await fetch("/api/openui/conversations", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ title: "New chat" }),
			})
			if (res.ok) {
				const data = (await res.json()) as { conversation?: { id: string } }
				if (data.conversation?.id) {
					onOpenConversation(data.conversation.id)
					return
				}
			}
		} catch {}
		setError("Could not create a new chat. Please try again.")
	}

	const groups = (["Today", "Previous 7 days", "Older than a week"] as const).map((label) => ({
		label,
		items: conversations.filter((c) => groupLabel(c.updatedAt) === label),
	}))

	return (
		<div className="mx-auto w-full max-w-3xl space-y-4 pb-8">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div>
					<h2 className="flex items-center gap-2 text-base font-bold text-[#e3edef]">
						<History className="h-4 w-4 text-[#75e4c7]" />
						Conversation history
					</h2>
					<p className="mt-1 text-xs text-[#81949a]">Saved OpenUI chats — prompts and answers never disappear. Click one to open it.</p>
				</div>
				<div className="flex items-center gap-2">
					<button
						type="button"
						onClick={() => void load()}
						title="Refresh history"
						className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#243642] bg-[#080d12] px-3 text-xs font-bold text-[#c7d3d6] transition-colors hover:border-[#75e4c7] hover:text-white"
					>
						<RefreshCw className="h-3.5 w-3.5" />
						Refresh
					</button>
					<button
						type="button"
						onClick={() => void createNew()}
						className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white transition-colors hover:bg-emerald-500"
					>
						<Plus className="h-3.5 w-3.5" />
						New chat
					</button>
				</div>
			</div>

			{error && (
				<div className="rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-3 text-xs text-red-200">{error}</div>
			)}

			{loading ? (
				<p className="text-xs text-[#81949a]">Loading conversations…</p>
			) : conversations.length === 0 ? (
				<div className="rounded-xl border border-[#1c2a33] bg-[#0b1218] p-5 text-xs text-[#81949a]">
					No saved conversations yet. Open OpenUI Live, ask anything, and your chats will be saved here forever.
				</div>
			) : (
				groups
					.filter((g) => g.items.length > 0)
					.map((group) => (
						<div key={group.label} className="space-y-2">
							<div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#81949a]">{group.label}</div>
							{group.items.map((c) => (
								<button
									key={c.id}
									type="button"
									onClick={() => onOpenConversation(c.id)}
									className="flex w-full items-center gap-3 rounded-xl border border-[#1c2a33] bg-[#0b1218] px-3.5 py-3 text-left transition-colors hover:border-[#2e4856] hover:bg-[#101820]"
								>
									<div className="min-w-0 flex-1">
										<div className="truncate text-xs font-bold text-[#e3edef]">{c.title}</div>
										<div className="mt-0.5 truncate text-[10.5px] text-[#81949a]">
											{c.messageCount} message{c.messageCount === 1 ? "" : "s"} · updated {new Date(c.updatedAt).toLocaleString()}
										</div>
									</div>
									<ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#81949a]" />
								</button>
							))}
						</div>
					))
			)}
		</div>
	)
}
