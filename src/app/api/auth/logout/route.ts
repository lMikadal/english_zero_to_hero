// Sign this device out (docs/plans/login-plan.md D): needs a session (the proxy answers 401 without one, which the page
// treats as already signed out); the logic is in src/lib/server/auth-handler.ts.
import { handleLogout } from "@/lib/server/auth-handler";

export const dynamic = "force-dynamic";

export const POST = (req: Request) => handleLogout(req);
