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

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
	const denied = await authorizeCorridorRequest(request, "viewer", { workspaceScoped: true })
	if (denied) return denied
	const { id } = await params
	const workspaceId = authorizedRequestWorkspaceId(request)
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
	const db = getCorridorDb()
	if (!db.getOpenUIConversation(id, workspaceId)) return NextResponse.json({ error: "Conversation not found." }, { status: 404 })
	let conversation = db.getOpenUIConversation(id, workspaceId)
	if (typeof body?.title === "string") {
		conversation = db.renameOpenUIConversation(id, body.title, workspaceId)
		if (!conversation) return NextResponse.json({ error: "Title cannot be empty." }, { status: 400 })
	}
	if (typeof body?.archived === "boolean") {
		conversation = db.archiveOpenUIConversation(id, body.archived, workspaceId)
		if (!conversation) return NextResponse.json({ error: "Conversation not found." }, { status: 404 })
	}
	if (!conversation) return NextResponse.json({ error: "Nothing to update. Send a title and/or archived flag." }, { status: 400 })
	return NextResponse.json({ conversation })
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
	const denied = await authorizeCorridorRequest(request, "controller", { workspaceScoped: true })
	if (denied) return denied
	const { id } = await params
	const workspaceId = authorizedRequestWorkspaceId(request)
	const deleted = getCorridorDb().deleteOpenUIConversationPermanently(id, workspaceId)
	if (!deleted) return NextResponse.json({ error: "Conversation not found." }, { status: 404 })
	return NextResponse.json({ ok: true, id })
}
