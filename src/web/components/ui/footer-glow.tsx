"use client";

import { useId, type ReactNode } from "react";
import Image from "next/image";
import { cn } from "@/web/lib/utils";

/**
 * FooterGlow / FooterWordmark — GAIA-style dark footer lockup, themed to the
 * CorridorAudit accent tokens. A giant halftone dot-grid wordmark bleeds off
 * the bottom edge over a bottom-center glow; dots fade in from the top and
 * brighten toward the base. Designed dark in both app themes.
 */

export interface FooterWordmarkProps {
	/** Word rendered as the halftone dot grid */
	text: string;
	/** Image mark composed left of the text */
	logoSrc?: string;
	/** Reserved ratio before the first draw */
	aspectRatio?: string;
	/** Font classes for the wordmark lettering */
	fontClassName?: string;
	className?: string;
}

export function FooterWordmark({
	text,
	logoSrc,
	aspectRatio = "23 / 4",
	fontClassName = "font-sans font-bold",
	className,
}: FooterWordmarkProps) {
	const uid = useId().replace(/[:]/g, "");
	const patternId = `footer-dots-${uid}`;
	const sheenId = `footer-sheen-${uid}`;

	const wordProps = {
		x: 600,
		y: 162,
		textAnchor: "middle" as const,
		fontSize: 176,
		fontWeight: 800,
		letterSpacing: 2,
		textLength: 1140,
		lengthAdjust: "spacingAndGlyphs" as const,
	};

	return (
		<div className={cn("flex w-full items-center gap-4 sm:gap-7", className)}>
			{logoSrc ? (
				<Image
					src={logoSrc}
					alt=""
					width={160}
					height={160}
					unoptimized
					className="mb-[3%] h-12 w-12 shrink-0 sm:h-20 sm:w-20 lg:h-24 lg:w-24"
				/>
			) : null}
			<svg
				viewBox="0 0 1200 208"
				preserveAspectRatio="xMidYMid meet"
				style={{ aspectRatio }}
				className={cn("block h-auto min-w-0 flex-1", fontClassName)}
				role="img"
				aria-label={text}
			>
				<title>{text}</title>
				<defs>
					<pattern id={patternId} width="7" height="7" patternUnits="userSpaceOnUse">
						<circle cx="3.5" cy="3.5" r="2.15" fill="#cfe8ff" fillOpacity="0.95" />
					</pattern>
					<linearGradient id={sheenId} x1="0%" y1="0%" x2="0%" y2="100%">
						<stop offset="0%" stopColor="#7dd3fc" stopOpacity="0.12" />
						<stop offset="42%" stopColor="var(--lp-cyan)" stopOpacity="0.45" />
						<stop offset="74%" stopColor="#38bdf8" stopOpacity="0.8" />
						<stop offset="100%" stopColor="#e0f2fe" stopOpacity="1" />
					</linearGradient>
				</defs>
				{/* Soft halo behind the letters */}
				<text {...wordProps} fill="#38bdf8" opacity="0.5" style={{ filter: "blur(22px)" }}>
					{text}
				</text>
				{/* Halftone dot grid */}
				<text {...wordProps} fill={`url(#${patternId})`}>
					{text}
				</text>
				{/* Vertical sheen: dim at the top, bright at the glowing base */}
				<text {...wordProps} fill={`url(#${sheenId})`} style={{ mixBlendMode: "screen" }}>
					{text}
				</text>
			</svg>
		</div>
	);
}

export interface FooterGlowProps {
	/** Word rendered as the halftone dot grid */
	text: string;
	/** Image mark composed left of the text */
	logoSrc?: string;
	/** Wallpaper image behind the glow */
	backgroundSrc?: string;
	/** Accent of the CSS glow when no wallpaper is given */
	glowColor?: string;
	/** Font classes for the wordmark lettering */
	fontClassName?: string;
	/** Content over the glow, below the wordmark (bottom bar) */
	children?: ReactNode;
	className?: string;
}

export function FooterGlow({
	text,
	logoSrc,
	backgroundSrc,
	glowColor = "var(--lp-accent, #5eead4)",
	fontClassName,
	children,
	className,
}: FooterGlowProps) {
	return (
		<div
			className={cn("relative overflow-hidden bg-[#010409]", className)}
			style={{
				backgroundImage:
					"radial-gradient(ellipse 90% 60% at 50% 108%, rgba(4, 18, 34, 0.9) 0%, rgba(1, 4, 9, 0) 70%)",
			}}
		>
			{/* Glow layer rising from the bottom edge */}
			<div className="absolute inset-0" aria-hidden="true">
				{backgroundSrc ? (
					<>
						<Image src={backgroundSrc} alt="" fill unoptimized className="object-cover" />
						<div
							className="absolute inset-0"
							style={{
								background: `radial-gradient(ellipse 70% 100% at 50% 115%, color-mix(in srgb, ${glowColor} 38%, transparent) 0%, transparent 70%)`,
							}}
						/>
					</>
				) : (
					<div
						className="absolute inset-0 motion-safe:animate-lp-pulse"
						style={{
							background: [
								`radial-gradient(ellipse 62% 92% at 50% 116%, color-mix(in srgb, ${glowColor} 42%, transparent) 0%, color-mix(in srgb, ${glowColor} 12%, transparent) 44%, transparent 72%)`,
								"radial-gradient(ellipse 55% 85% at 50% 118%, rgba(56, 189, 248, 0.34) 0%, transparent 68%)",
							].join(", "),
						}}
					/>
				)}
				{/* Top edge fades into the page background */}
				<div
					className="absolute inset-x-0 top-0 h-20"
					style={{ background: "linear-gradient(to bottom, var(--lp-bg), transparent)" }}
				/>
			</div>

			<div className="relative px-4 pt-14 sm:px-8 sm:pt-20">
				{/* Wordmark oversized and bleeding off the bottom + sides */}
				<div className="-ml-[5%] w-[110%] translate-y-[17%]">
					<FooterWordmark text={text} logoSrc={logoSrc} fontClassName={fontClassName} />
				</div>
			</div>
			{children ? <div className="relative z-10 px-6 pb-10">{children}</div> : null}
		</div>
	);
}
