import { connection } from "next/server";
import { apiError } from "@/lib/api/http";
import { requireAgent } from "@/lib/api/agent-auth";
import { enforceRateLimit } from "@/lib/api/rate-limit";
import { listAgentVideoCallRecords } from "@/lib/repositories/chatbotVideoRooms";

export async function GET(request: Request) {
  await connection();
  try {
    enforceRateLimit(request, "agent-video-call-history", 60);
    const agent = await requireAgent(request);
    const calls = await listAgentVideoCallRecords(agent.id);
    return Response.json(
      { calls },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
