import { NextResponse } from "next/server"
import { authorizeCorridorRequest, authorizedRequestWorkspaceId } from "@/core/security/authorization"
import { getCorridorDb } from "@/core/db/database"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
	const denied = await authorizeCorridorRequest(request, "viewer", { workspaceScoped: true })
	if (denied) return denied
	const { id } = await params
	const workspaceId = authorizedRequestWorkspaceId(request)
	const db = getCorridorDb()
	const conversation = db.getOpenUIConversation(id, workspaceId)
	if (!conversation) return NextResponse.json({ error: "Conversation not found." }, { status: 404 })
	const messages = db.listOpenUIMessages(id, workspaceId, 500)
	const latestCheckpoint = db.getLatestOpenUICheckpoint(id, workspaceId)
	const checkpoint = latestCheckpoint && latestCheckpoint.partialContent.trim() ? latestCheckpoint : null
	return NextResponse.json({ conversation, messages, checkpoint })
}
