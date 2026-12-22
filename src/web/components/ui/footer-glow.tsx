"use client";

import { useId, type ReactNode } from "react";
import Image from "next/image";
import { cn } from "@/web/lib/utils";

/**
 * FooterGlow / FooterWordmark — adapted to the CorridorAudit landing theme.
 * The wordmark is a halftone dot-grid lockup (SVG pattern fill) over a CSS
 * glow tinted with the app accent token, so it follows light/dark automatically.
 * Static by design, so it inherently respects prefers-reduced-motion.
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

	return (
		<div className={cn("flex w-full items-center gap-4 sm:gap-6", className)}>
			{logoSrc ? (
				<Image
					src={logoSrc}
					alt=""
					width={96}
					height={96}
					unoptimized
					className="h-10 w-10 shrink-0 sm:h-14 sm:w-14"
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
					<pattern id={patternId} width="11" height="11" patternUnits="userSpaceOnUse">
						<circle cx="5.5" cy="5.5" r="3.1" fill="var(--lp-ink)" fillOpacity="0.92" />
					</pattern>
					<linearGradient id={sheenId} x1="0%" y1="0%" x2="100%" y2="0%">
						<stop offset="0%" stopColor="var(--lp-accent)" />
						<stop offset="48%" stopColor="var(--lp-ink)" />
						<stop offset="100%" stopColor="var(--lp-cyan)" />
					</linearGradient>
				</defs>
				<text
					x="600"
					y="160"
					textAnchor="middle"
					fontSize="176"
					fontWeight="800"
					letterSpacing="2"
					textLength="1140"
					lengthAdjust="spacingAndGlyphs"
					fill={`url(#${patternId})`}
				>
					{text}
				</text>
				<text
					x="600"
					y="160"
					textAnchor="middle"
					fontSize="176"
					fontWeight="800"
					letterSpacing="2"
					textLength="1140"
					lengthAdjust="spacingAndGlyphs"
					fill={`url(#${sheenId})`}
					opacity="0.38"
				>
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
		<div className={cn("relative overflow-hidden", className)}>
			{/* Glow / wallpaper layer */}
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
								`radial-gradient(ellipse 65% 105% at 50% 118%, color-mix(in srgb, ${glowColor} 45%, transparent) 0%, color-mix(in srgb, ${glowColor} 13%, transparent) 46%, transparent 74%)`,
								"radial-gradient(ellipse 42% 80% at 88% 112%, color-mix(in srgb, var(--lp-cyan) 20%, transparent) 0%, transparent 68%)",
							].join(", "),
						}}
					/>
				)}
				{/* Top edge fades into the page background */}
				<div
					className="absolute inset-x-0 top-0 h-16"
					style={{ background: "linear-gradient(to bottom, var(--lp-bg), transparent)" }}
				/>
			</div>

			<div className="relative px-6 pb-8 pt-12 sm:px-10 sm:pt-16">
				<FooterWordmark text={text} logoSrc={logoSrc} fontClassName={fontClassName} />
				{children ? <div className="relative mt-8">{children}</div> : null}
			</div>
		</div>
	);
}
