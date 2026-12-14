// Sign in (docs/plans/login-plan.md D): public (src/lib/auth/public-paths.ts); the logic is in src/lib/server/auth-handler.ts.
import { handleLogin } from "@/lib/server/auth-handler";

export const dynamic = "force-dynamic";

export const POST = (req: Request) => handleLogin(req);
