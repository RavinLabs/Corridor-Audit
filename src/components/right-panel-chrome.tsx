"use client"

import React from "react"
import {
	Activity,
	BarChart3,
	Columns2,
	Compass,
	Download,
	Flag,
	Maximize2,
	Minimize2,
	PanelRightClose,
	Plus,
	Sparkles,
	X,
} from "lucide-react"
import { cn } from "@/lib/utils"

export type InspectorTabId = "cases" | "flags" | "artifacts" | "ledger" | "start"

interface InspectorTabMeta {
	id: InspectorTabId
	label: string
	icon: React.ComponentType<{ className?: string }>
}

interface RightPanelTabBarProps {
	openTabs: InspectorTabId[]
	activeTab: InspectorTabId
	counts: { cases: number; flags: number }
	splitMode: boolean
	fullscreen: boolean
	onSelectTab: (tab: InspectorTabId) => void
	onCloseTab: (tab: InspectorTabId) => void
	onNewTab: () => void
	onToggleSplit: () => void
	onToggleFullscreen: () => void
	onCollapse: () => void
	onCloseMobile: () => void
}

function getTabMeta(id: InspectorTabId, counts: { cases: number; flags: number }): InspectorTabMeta {
	switch (id) {
		case "cases":
			return { id, label: counts.cases > 0 ? `Cases ${counts.cases}` : "Cases", icon: Activity }
		case "flags":
			return { id, label: counts.flags > 0 ? `Flags ${counts.flags}` : "Flags", icon: Flag }
		case "artifacts":
			return { id, label: "Artifacts", icon: Download }
		case "ledger":
			return { id, label: "Ledger", icon: BarChart3 }
		case "start":
		default:
			return { id: "start", label: "Start", icon: Compass }
	}
}

export function RightPanelTabBar({
	openTabs,
	activeTab,
	counts,
	splitMode,
	fullscreen,
	onSelectTab,
	onCloseTab,
	onNewTab,
	onToggleSplit,
	onToggleFullscreen,
	onCollapse,
	onCloseMobile,
}: RightPanelTabBarProps) {
	return (
		<div className="flex h-10 shrink-0 items-center gap-1 border-b border-[#1c2a33] bg-[#080d12] px-2">
			<div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
				{openTabs.map((tabId) => {
					const meta = getTabMeta(tabId, counts)
					const Icon = meta.icon
					const active = tabId === activeTab
					return (
						<div
							key={tabId}
							role="tab"
							aria-selected={active}
							className={cn(
								"group flex shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-all",
								active
									? "border-[#2a3f4c] bg-[#0d141b] text-[#e3edef] shadow-sm"
									: "border-transparent bg-transparent text-[#81949a] hover:bg-[#101820] hover:text-[#e3edef]",
							)}
						>
							<button
								type="button"
								onClick={() => onSelectTab(tabId)}
								className="flex cursor-pointer items-center gap-1.5 outline-none"
							>
								<Icon
									className={cn(
										"h-3 w-3 shrink-0",
										active ? "text-[#75e4c7]" : "text-[#71858c] group-hover:text-[#9cb0b7]",
									)}
								/>
								<span className="whitespace-nowrap">{meta.label}</span>
							</button>
							<button
								type="button"
								aria-label={`Close ${meta.label} tab`}
								onClick={(e) => {
									e.stopPropagation()
									onCloseTab(tabId)
								}}
								className={cn(
									"ml-0.5 flex h-4 w-4 cursor-pointer items-center justify-center rounded transition-colors",
									active
										? "text-[#81949a] hover:bg-[#1c2a33] hover:text-white"
										: "text-[#61757d] opacity-70 hover:bg-[#1c2a33] hover:text-white hover:opacity-100",
								)}
							>
								<X className="h-2.5 w-2.5" />
							</button>
						</div>
					)
				})}
				<button
					type="button"
					onClick={onNewTab}
					data-tooltip="New tab"
					aria-label="Open new tab"
					className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#81949a] transition-colors hover:bg-[#101820] hover:text-[#e3edef]"
				>
					<Plus className="h-3.5 w-3.5" />
				</button>
			</div>

			<div className="flex shrink-0 items-center gap-0.5 border-l border-[#1c2a33] pl-1.5">
				<button
					type="button"
					onClick={onToggleSplit}
					data-tooltip={splitMode ? "Default width (Ctrl+\\)" : "Widen panel (Ctrl+\\)"}
					aria-label={splitMode ? "Default panel width" : "Widen panel"}
					className={cn(
						"hidden h-6 w-6 cursor-pointer items-center justify-center rounded-md transition-colors md:inline-flex",
						splitMode
							? "bg-[#0d2725] text-[#75e4c7]"
							: "text-[#71858c] hover:bg-[#101820] hover:text-[#e3edef]",
					)}
				>
					<Columns2 className="h-3.5 w-3.5" />
				</button>
				<button
					type="button"
					onClick={onToggleFullscreen}
					data-tooltip={fullscreen ? "Exit fullscreen (Ctrl+Alt+Enter)" : "Fullscreen (Ctrl+Alt+Enter)"}
					aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
					className={cn(
						"hidden h-6 w-6 cursor-pointer items-center justify-center rounded-md transition-colors md:inline-flex",
						fullscreen
							? "bg-[#0d2725] text-[#75e4c7]"
							: "text-[#71858c] hover:bg-[#101820] hover:text-[#e3edef]",
					)}
				>
					{fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
				</button>
				<button
					type="button"
					onClick={onCollapse}
					data-tooltip="Collapse inspection panel (Ctrl+Alt+B)"
					aria-label="Collapse inspection panel"
					className="hidden h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#71858c] transition-colors hover:bg-[#101820] hover:text-[#e3edef] md:inline-flex"
				>
					<PanelRightClose className="h-3.5 w-3.5" />
				</button>
				<button
					type="button"
					onClick={onCloseMobile}
					data-tooltip="Close inspector"
					aria-label="Close inspector"
					className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#71858c] transition-colors hover:bg-[#101820] hover:text-[#e3edef] md:hidden"
				>
					<X className="h-3.5 w-3.5" />
				</button>
			</div>
		</div>
	)
}

interface RightPanelStartViewProps {
	counts: { cases: number; flags: number; ledger: number }
	onOpenTab: (tab: InspectorTabId) => void
	onOpenOpenUILive: () => void
}

export function RightPanelStartView({
	counts,
	onOpenTab,
	onOpenOpenUILive,
}: RightPanelStartViewProps) {
	const items: Array<{
		id: string
		title: string
		subtitle: string
		shortcut: string
		icon: React.ComponentType<{ className?: string }>
		accent: string
		onClick: () => void
	}> = [
		{
			id: "cases",
			title: "Cases & verdicts",
			subtitle: `${counts.cases} reconciled settlement case${counts.cases === 1 ? "" : "s"}`,
			shortcut: "1",
			icon: Activity,
			accent: "text-[#75e4c7]",
			onClick: () => onOpenTab("cases"),
		},
		{
			id: "flags",
			title: "Flagged disputes",
			subtitle: `${counts.flags} disputed fee item${counts.flags === 1 ? "" : "s"}`,
			shortcut: "2",
			icon: Flag,
			accent: "text-red-300",
			onClick: () => onOpenTab("flags"),
		},
		{
			id: "artifacts",
			title: "Artifacts & exports",
			subtitle: "Download PDF, CSV, TXT, and JSON reports",
			shortcut: "3",
			icon: Download,
			accent: "text-[#f0c77f]",
			onClick: () => onOpenTab("artifacts"),
		},
		{
			id: "ledger",
			title: "Audit ledger",
			subtitle: `${counts.ledger} recent agent & verdict events`,
			shortcut: "4",
			icon: BarChart3,
			accent: "text-sky-300",
			onClick: () => onOpenTab("ledger"),
		},
		{
			id: "openui",
			title: "OpenUI Live",
			subtitle: "Ask questions and stream live OpenUI Lang",
			shortcut: "Live",
			icon: Sparkles,
			accent: "text-[#75e4c7]",
			onClick: onOpenOpenUILive,
		},
	]

	return (
		<div className="flex h-full flex-col items-center justify-center px-4 py-8">
			<div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#1c2a33] bg-[#080d12] text-[#71858c]">
				<Compass className="h-6 w-6" />
			</div>
			<div className="w-full max-w-sm space-y-2">
				{items.map((item) => {
					const Icon = item.icon
					return (
						<button
							key={item.id}
							type="button"
							onClick={item.onClick}
							className="group flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#1c2a33] bg-[#080d12] px-3.5 py-2.5 text-left transition-all hover:border-[#2e4856] hover:bg-[#101820]"
						>
							<div className="flex min-w-0 items-center gap-3">
								<div className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#101820] group-hover:bg-[#142029]", item.accent)}>
									<Icon className="h-3.5 w-3.5" />
								</div>
								<div className="min-w-0">
									<div className="truncate text-xs font-bold text-[#e3edef]">{item.title}</div>
									<div className="truncate text-[10.5px] text-[#81949a]">{item.subtitle}</div>
								</div>
							</div>
							<span className="shrink-0 rounded-md border border-[#1c2a33] bg-[#0d141b] px-1.5 py-0.5 font-mono text-[10px] text-[#71858c]">
								{item.shortcut}
							</span>
						</button>
					)
				})}
			</div>
		</div>
	)
}
