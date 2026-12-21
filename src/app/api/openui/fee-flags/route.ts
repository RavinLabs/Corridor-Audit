import { NextResponse } from "next/server"
import { authorizeCorridorRequest, authorizedRequestWorkspaceId } from "@/core/security/authorization"
import { getCorridorDb } from "@/core/db/database"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request) {
	const denied = await authorizeCorridorRequest(request, "viewer", { workspaceScoped: true })
	if (denied) return denied
	const workspaceId = authorizedRequestWorkspaceId(request)
	const events = getCorridorDb().listWorkspaceAuditEvents(workspaceId, 5000)
	const flags = new Map<string, Record<string, unknown>>()
	for (const event of events) {
		if (event.action !== "openui.fee_flag") continue
		const metadata = event.metadata as Record<string, unknown>
		const key = `${event.targetId}:${String(metadata.item ?? "")}`
		if (metadata.flagged) flags.set(key, { caseId: event.targetId, ...metadata })
		else flags.delete(key)
	}
	return NextResponse.json({ flags: [...flags.values()] })
}

export async function POST(request: Request) {
	const denied = await authorizeCorridorRequest(request, "controller", { workspaceScoped: true })
	if (denied) return denied
	const body = await request.json().catch(() => null) as Record<string, unknown> | null
	const caseId = typeof body?.caseId === "string" ? body.caseId.trim() : ""
	const item = typeof body?.item === "string" ? body.item.trim() : ""
	if (!caseId || !item || typeof body?.flagged !== "boolean") {
		return NextResponse.json({ error: "A case, fee item, and flag state are required." }, { status: 400 })
	}
	const workspaceId = authorizedRequestWorkspaceId(request)
	getCorridorDb().appendWorkspaceAuditEvent({
		workspaceId,
		actorType: "user",
		action: "openui.fee_flag",
		targetType: "case",
		targetId: caseId,
		metadata: { item, flagged: body.flagged, charged: String(body.charged ?? ""), expected: String(body.expected ?? "") },
	})
	return NextResponse.json({ ok: true, caseId, item, flagged: body.flagged })
}
