import { learnBonusRequestSchema } from "@/lib/bonus/contract";
import { handleLearnBonus } from "@/lib/server/bonus-handler";
import { runJsonRoute } from "@/lib/server/route";

export const dynamic = "force-dynamic";

export const POST = (req: Request) => runJsonRoute(req, { validate: (b) => learnBonusRequestSchema.safeParse(b).success, handler: handleLearnBonus });
