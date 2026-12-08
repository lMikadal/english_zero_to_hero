import { handleSetAccent } from "@/lib/server/settings-handler";
import { runJsonRoute } from "@/lib/server/route";
import { accentRequestSchema } from "@/lib/settings/contract";

export const dynamic = "force-dynamic";

export const POST = (req: Request) => runJsonRoute(req, { validate: (b) => accentRequestSchema.safeParse(b).success, handler: handleSetAccent });
