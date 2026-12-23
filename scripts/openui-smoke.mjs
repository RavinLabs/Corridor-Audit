// OpenUI smoke gate. Default (offline): spec-drift check + parser fixtures, no network/model calls.
// Live mode: npm run openui:smoke -- --live   (posts fixed prompts to a running server and validates replies)
import { readFileSync } from "node:fs"
import { createStreamingParser } from "@openuidev/lang-core"
import { openuiChatLibrary, openuiLibrary } from "@openuidev/react-ui/genui-lib"
import { corridorOpenUILibrary } from "../src/lib/openui-corridor.tsx"

const live = process.argv.includes("--live")
const baseUrl = process.env.OPENUI_BASE_URL || "http://127.0.0.1:1254"
let failures = 0
const check = (name, ok, detail = "") => {
	console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`)
	if (!ok) failures++
}
const canon = (v) =>
	Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v

const committedSpec = JSON.parse(readFileSync(new URL("../src/lib/openui-library-spec.json", import.meta.url), "utf8"))
const generatedSpec = corridorOpenUILibrary.toSpec()
check(
	"spec matches library (no drift)",
	JSON.stringify(canon(committedSpec)) === JSON.stringify(canon(generatedSpec)),
	`${Object.keys(committedSpec.components ?? {}).length} committed vs ${Object.keys(generatedSpec.components ?? {}).length} generated components`,
)

const upstreamComponents = new Set([
	...Object.keys(openuiLibrary.components),
	...Object.keys(openuiChatLibrary.components),
])
const mergedComponentNames = new Set(Object.keys(generatedSpec.components ?? {}))
check(
	"all general and chat OpenUI components are registered",
	upstreamComponents.size === 86 && [...upstreamComponents].every((name) => mergedComponentNames.has(name)),
	`${upstreamComponents.size} upstream components available`,
)
const appVisualComponents = [
	"AuditStack",
	"AuditGrid",
	"VerdictBanner",
	"MetricTile",
	"FxSpreadCard",
	"FeeAuditTable",
	"EvidenceList",
	"CorridorBarChart",
	"SettlementGateCard",
	"CalloutNote",
	"Sparkline",
	"ProgressBar",
	"Heatmap",
	"Gauge",
	"VisualPlaceholder",
	"FlowDiagram",
	"Infographic",
	"ThemeFrame",
	"Thumbnail",
	"Banner",
]
check(
	"all app-specific visual and settlement components are registered",
	appVisualComponents.length === 20 &&
		appVisualComponents.every((name) => mergedComponentNames.has(name)) &&
		mergedComponentNames.size === upstreamComponents.size + appVisualComponents.length,
	`${appVisualComponents.length} app-specific components plus ${upstreamComponents.size} upstream components`,
)

const validate = (program) => {
	const parser = createStreamingParser(committedSpec.schema, committedSpec.root)
	const result = parser.set(program, true)
	return result.meta?.errors ?? []
}
const expectValid = (name, program) => {
	const errors = validate(program)
	check(name, errors.length === 0, errors.length ? errors.slice(0, 3).map((e) => `${e.component}: ${e.message}`).join("; ") : "0 errors")
}

expectValid(
	"fixture: generic dashboard",
	`root = Stack([header, kpis, chart], "column", "l")
header = Card([CardHeader("Q4 Budget", "Sample data")], "card")
kpis = Stack([kpi1, kpi2], "row", "m", "start", "start", true)
kpi1 = Card([TextContent("Revenue", "small"), TextContent("$1.24M", "large-heavy")], "card")
kpi2 = Card([TextContent("Runway", "small"), TextContent("14 months", "large-heavy")], "card")
chart = AreaChart(["Oct", "Nov", "Dec"], [Series("Inflow", [420, 380, 440])], "linear", "Month", "EUR", 260)`,
)

expectValid(
	"fixture: corridor case",
	`root = Stack([banner, note], "column", "l")
banner = VerdictBanner("CASE-2026-001", "Test case", "EUR -> EUR", "REVIEW REQUIRED", "warn", "10.00 shortfall", "Explained by platform fee under SHA.")
note = CalloutNote("Next step", "Confirm fee clause.", "warn")`,
)

expectValid(
	"fixture: new components",
	`root = Stack([spark, progress, heat, gauge, visual], "column", "m")
spark = Sparkline("Revenue trend", [10, 14, 12, 18, 22], "+8%", "ok")
progress = ProgressBar("Budget used", 316, 516, "$316K of $516K", "warn")
heat = Heatmap("Activity", [1, 5, 9, 3, 7, 12, 4, 8], 4, "ok")
gauge = Gauge("Recovery rate", 96, 100, "96%", "ok")
visual = VisualPlaceholder("Weekly digest", "Sample visual, no photo available.", "info")`,
)

expectValid(
	"fixture: banner, thumbnail, flow, infographic, theme, and chat blocks",
	`root = Stack([theme, answer], "column", "m")
theme = ThemeFrame([flow, infographic, thumbnail, banner], "ocean", "comfortable")
flow = FlowDiagram("Settlement review path", "Sample workflow", "horizontal", [{"id":"received","title":"Payment received","stage":0,"status":"complete"},{"id":"review","title":"Review fees","stage":1,"lane":0,"status":"active"},{"id":"approve","title":"Approve settlement","stage":2,"status":"pending"}], [{"from":"received","to":"review","label":"matched"},{"from":"review","to":"approve","label":"clear"}])
infographic = Infographic("Case summary", "Sample values", "One item needs review.", "mint", [{"label":"Variance","value":"€12.40","detail":"Sample figure","tone":"review"}], [{"heading":"Evidence","body":"Sample evidence summary","tag":"Demo"}])
thumbnail = Thumbnail("https://example.com/sample-preview.png", "Sample preview image", "Payment proof", "Clearly labelled parser fixture", "compact")
banner = Banner("Manual review", "A sample item needs evidence.", "Sample status", "warning")
answer = Card([sections, followups], "card", "column", "m")
sections = SectionBlock([finding], false)
finding = SectionItem("finding","Finding",[TextContent("Fee check: review required.")])
followups = FollowUpBlock([followup])
followup = FollowUpItem("Compare another case")`,
)

const invalidErrors = validate(`root = Stack([bogus], "column", "l")
bogus = NoSuchComponent("x")`)
check("fixture: invalid program is detected", invalidErrors.length > 0, `${invalidErrors.length} error(s) reported`)

if (live) {
	const postPrompt = async (prompt) => {
		const res = await fetch(`${baseUrl}/api/openui/stream`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ prompt }),
		})
		if (!res.ok) throw new Error(`HTTP ${res.status}`)
		const text = await res.text()
		let final = null
		const streamErrors = []
		for (const line of text.split("\n")) {
			const t = line.trim()
			if (!t) continue
			try {
				const j = JSON.parse(t)
				if (j.type === "replace") final = j.text
				if (j.type === "error") streamErrors.push(j.message)
			} catch {}
		}
		return { final, streamErrors }
	}
	const dash = await postPrompt(
		"Create a Q4 budget dashboard: KPI cards for revenue, operating spend, gross margin and runway, a monthly cash flow chart, budget vs actual horizontal bars by department, and a recent invoices table. Use clearly labelled sample data.",
	)
	check("live: dashboard stream ok", Boolean(dash.final) && dash.streamErrors.length === 0 && /^\s*root\s*=/m.test(dash.final ?? ""), dash.streamErrors.join(" | "))
	if (dash.final) check("live: dashboard validates clean", validate(dash.final).length === 0, `chars=${dash.final.length}`)
	const audit = await postPrompt("Audit the selected case: explain the verdict, fee findings, evidence and recommended next step.")
	check("live: case audit stream ok", Boolean(audit.final) && audit.streamErrors.length === 0 && /^\s*root\s*=/m.test(audit.final ?? ""), audit.streamErrors.join(" | "))
	if (audit.final) {
		check("live: case audit uses corridor components", /VerdictBanner/.test(audit.final), "VerdictBanner present")
		check("live: case audit validates clean", validate(audit.final).length === 0, `chars=${audit.final.length}`)
	}
	const media = await postPrompt(
		"Create a polished welcome panel for this app with a prominent feature banner and a compact logo thumbnail. Use the supplied local assets /banner.svg and /logo.svg with clear alt text. Add a consistent palette and three short feature cards. Do not invent image URLs or real business facts.",
	)
	check("live: banner and thumbnail stream ok", Boolean(media.final) && media.streamErrors.length === 0 && /^\s*root\s*=/m.test(media.final ?? ""), media.streamErrors.join(" | "))
	if (media.final) {
		check("live: model chose Banner", /\bBanner\s*\(/.test(media.final), "Banner present")
		check("live: model chose Thumbnail", /\bThumbnail\s*\(/.test(media.final), "Thumbnail present")
		check("live: visual composition validates clean", validate(media.final).length === 0, `chars=${media.final.length}`)
	}
}

console.log(failures === 0 ? "\nSMOKE PASS" : `\nSMOKE FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
