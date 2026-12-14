import { conversationRequestSchema } from "@/lib/conversation/contract";
import { handleConversation } from "@/lib/server/conversation-handler";
import { runJsonRoute } from "@/lib/server/route";

export const dynamic = "force-dynamic";

export const POST = (req: Request) => runJsonRoute(req, { validate: (b) => conversationRequestSchema.safeParse(b).success, handler: (body, deps) => handleConversation(body, deps) });
