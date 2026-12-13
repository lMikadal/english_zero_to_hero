import { handleWritingFeedback } from "@/lib/server/writing-feedback-handler";
import { runJsonRoute } from "@/lib/server/route";
import { writingFeedbackRequestSchema } from "@/lib/writing-feedback/contract";

export const dynamic = "force-dynamic";

export const POST = (req: Request) => runJsonRoute(req, { validate: (b) => writingFeedbackRequestSchema.safeParse(b).success, handler: (body, deps) => handleWritingFeedback(body, deps) });
