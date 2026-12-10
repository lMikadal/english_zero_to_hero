import { checkInRequestSchema } from "@/lib/rewards/contract";
import { handleCheckIn } from "@/lib/server/rewards-handler";
import { runJsonRoute } from "@/lib/server/route";

export const dynamic = "force-dynamic";

export const POST = (req: Request) => runJsonRoute(req, { validate: (b) => checkInRequestSchema.safeParse(b).success, handler: handleCheckIn });
