"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Check, ChevronDown } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { cn } from "@/lib/utils"

export interface SelectOption {
	value: string
	label: string
	description?: string
}

interface SelectBoxProps {
	value: string
	options: SelectOption[]
	onChange: (value: string) => void
	placeholder?: string
	title?: string
	className?: string
	buttonClassName?: string
	menuClassName?: string
}

export function SelectBox({
	value,
	options,
	onChange,
	placeholder = "Select...",
	title,
	className,
	buttonClassName,
	menuClassName,
}: SelectBoxProps) {
	const [open, setOpen] = useState(false)
	const containerRef = useRef<HTMLDivElement | null>(null)

	useEffect(() => {
		if (!open) return
		const onMouseDown = (e: MouseEvent) => {
			if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
				setOpen(false)
			}
		}
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") setOpen(false)
		}
		window.addEventListener("mousedown", onMouseDown)
		window.addEventListener("keydown", onKeyDown)
		return () => {
			window.removeEventListener("mousedown", onMouseDown)
			window.removeEventListener("keydown", onKeyDown)
		}
	}, [open])

	const active = options.find((o) => o.value === value)

	return (
		<div ref={containerRef} className={cn("relative", className)}>
			<motion.button
				type="button"
				title={title}
				aria-expanded={open}
				whileTap={{ scale: 0.985 }}
				transition={{ duration: 0.1 }}
				onClick={() => setOpen((v) => !v)}
				className={cn(
					"flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#32454d] bg-[#080d12] px-3 text-left text-xs font-semibold text-[#e3edef] transition-colors hover:border-[#4b646f] focus:border-emerald-600 focus:outline-none",
					buttonClassName,
				)}
			>
				<span className="truncate">{active ? active.label : placeholder}</span>
				<motion.span
					animate={{ rotate: open ? 180 : 0 }}
					transition={{ type: "spring", stiffness: 380, damping: 24 }}
					className="inline-flex shrink-0"
				>
					<ChevronDown className="h-3.5 w-3.5 text-[#81949a]" />
				</motion.span>
			</motion.button>

			<AnimatePresence>
				{open && (
					<motion.div
						initial={{ opacity: 0, y: -12, scale: 0.92 }}
						animate={{ opacity: 1, y: 0, scale: 1 }}
						exit={{ opacity: 0, y: -8, scale: 0.94 }}
						transition={{ type: "spring", stiffness: 420, damping: 28, mass: 0.7 }}
						style={{ transformOrigin: "top center" }}
						className={cn(
							"absolute left-0 z-50 mt-1.5 max-h-64 w-full min-w-[220px] overflow-y-auto rounded-xl border border-[#32454d] bg-[#0d141b] p-1.5 shadow-xl",
							menuClassName,
						)}
					>
						{options.map((opt, idx) => {
							const selected = opt.value === value
							return (
								<motion.button
									key={opt.value}
									type="button"
									initial={{ opacity: 0, x: -6 }}
									animate={{ opacity: 1, x: 0 }}
									transition={{ duration: 0.18, delay: Math.min(idx * 0.035, 0.14), ease: [0.22, 1, 0.36, 1] }}
									onClick={() => {
										onChange(opt.value)
										setOpen(false)
									}}
									className={cn(
										"flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors",
										selected
											? "bg-[#0d2725] font-bold text-[#75e4c7]"
											: "text-[#c7d3d6] hover:bg-[#101820] hover:text-[#e3edef]",
									)}
								>
									<div className="min-w-0">
										<div className="truncate">{opt.label}</div>
										{opt.description && (
											<div className="truncate text-[10.5px] opacity-75">{opt.description}</div>
										)}
									</div>
									{selected && <Check className="h-3.5 w-3.5 shrink-0 text-[#62e1c3]" />}
								</motion.button>
							)
						})}
					</motion.div>
				)}
			</AnimatePresence>
		</div>
	)
}
