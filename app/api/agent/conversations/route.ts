import { connection } from "next/server";
import { apiError, ApiError, validationError } from "@/lib/api/http";
import { requireAgent } from "@/lib/api/agent-auth";
import { enforceRateLimit } from "@/lib/api/rate-limit";
import { agentConversationLocationSchema } from "@/lib/chat/schemas";
import {
  listAgentConversationLocationCounts,
  listAgentConversations,
} from "@/lib/repositories/chatbotAgents";

export async function GET(request: Request) {
  await connection();
  try {
    enforceRateLimit(request, "agent-conversations", 60);
    const agent = await requireAgent(request);
    const rawLocation = new URL(request.url).searchParams.get("location") ?? "all";
    const parsedLocation = agentConversationLocationSchema.safeParse(rawLocation);
    if (!parsedLocation.success) return validationError(parsedLocation.error);
    if (
      parsedLocation.data !== "all" &&
      parsedLocation.data !== agent.locationSlug
    ) {
      throw new ApiError("AGENT_CITY_FORBIDDEN", 404);
    }
    const [conversations, locationCounts] = await Promise.all([
      listAgentConversations(agent.id, agent.locationSlug),
      listAgentConversationLocationCounts(agent.id, agent.locationSlug),
    ]);
    return Response.json(
      { conversations, locationCounts },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
