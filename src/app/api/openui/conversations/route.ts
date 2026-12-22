import { NextResponse } from "next/server"
import { authorizeCorridorRequest, authorizedRequestWorkspaceId } from "@/core/security/authorization"
import { getCorridorDb } from "@/core/db/database"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request) {
	const denied = await authorizeCorridorRequest(request, "viewer", { workspaceScoped: true })
	if (denied) return denied
	const workspaceId = authorizedRequestWorkspaceId(request)
	const conversations = getCorridorDb().listOpenUIConversations(workspaceId)
	return NextResponse.json({ conversations })
}

export async function POST(request: Request) {
	const denied = await authorizeCorridorRequest(request, "viewer", { workspaceScoped: true })
	if (denied) return denied
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
	const title = typeof body?.title === "string" ? body.title.trim().slice(0, 120) : undefined
	const workspaceId = authorizedRequestWorkspaceId(request)
	const conversation = getCorridorDb().createOpenUIConversation(workspaceId, title)
	return NextResponse.json({ conversation })
}
