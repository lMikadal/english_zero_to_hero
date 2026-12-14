import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/LoginForm";
import { getDb } from "@/db/client";
import { hasAnyLogin } from "@/lib/auth/accounts";
import { safeNextPath } from "@/lib/auth/next-path";
import { loadErrorScreen } from "@/lib/server/page-errors";
import { FirstRunScreen } from "./FirstRunScreen";

export const metadata: Metadata = { title: "เข้าสู่ระบบ · English Zero to Hero" };

// Whether anyone can sign in yet is read per request.
export const dynamic = "force-dynamic";

// /login (docs/plans/login-plan.md I): public (src/lib/auth/public-paths.ts), never stored by the service worker
// (src/lib/sw/strategy.ts), no menu bar. The root layout binds no learner here (the proxy marks the page public).
// Nobody can sign in yet (no account with a password): the first-run screen with the command, no form.
// The database cannot be reached: the database screen with a retry of this address (never a redirect: no loop).
export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const next = safeNextPath((await searchParams).next);
  let ready: boolean;
  try {
    ready = await hasAnyLogin(getDb());
  } catch (e) {
    return loadErrorScreen(e, next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`, { log: "Cannot check whether an account exists:" });
  }
  if (!ready) return <FirstRunScreen />;
  return <LoginForm next={next} />;
}
