import { NextResponse } from "next/server"
import { initCorridorOrchestrator } from "@/runtime/orchestrator"
import { authorizeCorridorRequest } from "@/core/security/authorization"
import { DEFAULT_WORKSPACE_ID, getCorridorDb } from "@/core/db/database"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request) {
	const denied = await authorizeCorridorRequest(request, "viewer")
	if (denied) return denied
	const url = new URL(request.url)
	const lightMode = url.searchParams.get("light") === "1"
	const onlyTrajectoryFor = url.searchParams.get("trajectoryCaseId")?.trim() || ""

	const orchestrator = initCorridorOrchestrator()
	const db = getCorridorDb()
	const verdicts = [...orchestrator.state.auditByCaseId.values()].reverse()
	const cases = [...orchestrator.state.casesById.values()].map((c) => {
		const includeTrajectory = !lightMode || (onlyTrajectoryFor && onlyTrajectoryFor === c.caseId)
		const includeDetails = !lightMode || (onlyTrajectoryFor && onlyTrajectoryFor === c.caseId)
		return {
			caseId: c.caseId,
			title: c.title,
			channelLabel: c.channelLabel,
			corridor: `${c.invoice?.expectedAmount.currency ?? c.wire.instructedAmount?.currency ?? "USD"} → ${c.wire.settledAmount.currency}`,
			invoiced: c.invoice?.expectedAmount ?? null,
			settled: c.wire.settledAmount,
			...(includeDetails ? {
				rawCase: c,
				terms: orchestrator.state.termsByCaseId.get(c.caseId) ?? null,
				fx: orchestrator.state.fxByCaseId.get(c.caseId) ?? null,
				wire: orchestrator.state.wireByCaseId.get(c.caseId) ?? null,
				anomaly: orchestrator.state.anomalyByCaseId.get(c.caseId) ?? null,
			} : {}),
			verdict: orchestrator.state.auditByCaseId.get(c.caseId) ?? null,
			...(includeDetails ? { pauseCheckpoint:
				orchestrator.state.pausedCheckpointsByCaseId.get(c.caseId) ??
				db.loadCasePauseCheckpoint(c.caseId, DEFAULT_WORKSPACE_ID) ??
				null } : {}),
			trajectory: includeTrajectory
				? db.listCaseTrajectoryEvents(c.caseId, DEFAULT_WORKSPACE_ID)
				: null,
		}
	})

	return NextResponse.json({
		verdicts,
		cases,
		ledgerEvents: orchestrator.state.ledgerEvents,
		queueStats: orchestrator.state.queueStats,
		pendingApprovals: db.listPendingApprovals(DEFAULT_WORKSPACE_ID),
	})
}
