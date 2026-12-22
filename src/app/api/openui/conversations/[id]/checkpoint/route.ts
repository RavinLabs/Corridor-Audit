import { NextResponse } from "next/server"
import { authorizeCorridorRequest, authorizedRequestWorkspaceId } from "@/core/security/authorization"
import { getCorridorDb } from "@/core/db/database"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Save/update a conversation checkpoint (partial streamed output) so an
// interrupted or cancelled generation can always be resumed, never lost.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
	const denied = await authorizeCorridorRequest(request, "viewer", { workspaceScoped: true })
	if (denied) return denied
	const { id } = await params
	const workspaceId = authorizedRequestWorkspaceId(request)
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
	const partialContent = typeof body?.partialContent === "string" ? body.partialContent : ""
	const status = typeof body?.status === "string" ? body.status.slice(0, 32) : "interrupted"
	const db = getCorridorDb()

	const checkpointId = typeof body?.checkpointId === "string" ? body.checkpointId.trim() : ""
	if (checkpointId) {
		const updated = db.updateOpenUICheckpoint({ id: checkpointId, partialContent, status, workspaceId })
		if (!updated) return NextResponse.json({ error: "Checkpoint not found." }, { status: 404 })
		return NextResponse.json({ checkpoint: updated })
	}

	const created = db.createOpenUICheckpoint({
		conversationId: id,
		viewMode: typeof body?.viewMode === "string" ? body.viewMode : "ui",
		caseId: typeof body?.caseId === "string" ? body.caseId : null,
		workspaceId,
	})
	if (!created) return NextResponse.json({ error: "Conversation not found." }, { status: 404 })
	const updated = db.updateOpenUICheckpoint({ id: created.id, partialContent, status, workspaceId })
	return NextResponse.json({ checkpoint: updated ?? created })
}
