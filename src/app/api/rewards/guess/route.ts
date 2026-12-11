import { guessRequestSchema } from "@/lib/rewards/contract";
import { handleGuess } from "@/lib/server/rewards-handler";
import { runJsonRoute } from "@/lib/server/route";

export const dynamic = "force-dynamic";

export const POST = (req: Request) => runJsonRoute(req, { validate: (b) => guessRequestSchema.safeParse(b).success, handler: (body, deps) => handleGuess(body, deps) });
