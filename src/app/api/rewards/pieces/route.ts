import { pieceRequestSchema } from "@/lib/rewards/contract";
import { handleBuyPiece } from "@/lib/server/rewards-handler";
import { runJsonRoute } from "@/lib/server/route";

export const dynamic = "force-dynamic";

export const POST = (req: Request) => runJsonRoute(req, { validate: (b) => pieceRequestSchema.safeParse(b).success, handler: (body, deps) => handleBuyPiece(body, deps) });
