// The ONE place that decides who the current user is (docs/plans/login-plan.md E): the ezh_session cookie, checked against
// the database (sessions, by the token's hash). Nothing else, no header. No cookie or no live session = NotSignedInError:
// pages redirect to /login (src/lib/server/page-errors.tsx), API routes answer 401 (src/lib/server/route.ts). The proxy
// (src/proxy.ts) has already checked the same session before any page or route runs; this is the second layer, for a
// session that ends in between. Nothing here creates a learner any more; it creates the signed-in learner's profile row
// on their first request.
import { headers as requestHeaders, cookies } from "next/headers";
import { cache } from "react";
import { getDb } from "@/db/client";
import type { DbOrTx } from "@/db/types";
import type { QueueLearner } from "@/lib/api-client/learner";
import { getAccount } from "@/lib/auth/accounts";
import { NotSignedInError } from "@/lib/auth/errors";
import { GATE_HEADER } from "@/lib/auth/gate";
import { isWellFormedToken, readSession, SESSION_COOKIE } from "@/lib/auth/session";
import { ensureProfile } from "./local-user";
import { rethrowIfSignedOut } from "./signed-out";

// The owner's id and the command-only creation of that learner live in ./local-user (no Next.js imports: the account
// commands bundle it into users.mjs); re-exported here for the callers that always imported them from this file.
export { ensureLocalUser, LOCAL_USER_ID } from "./local-user";

export type SignedInLearner = { id: string; name: string; isOwner: boolean };

/** The learner of a session token at `now`, or null (malformed, unknown, expired, deleted). Renews a day-old session. */
export async function userIdForToken(db: DbOrTx, token: string, now: Date): Promise<string | null> {
  return (await readSession(db, token, now))?.userId ?? null;
}

/** The same, with the learner's login name and owner flag (null when the learner no longer exists). */
export async function learnerForToken(db: DbOrTx, token: string, now: Date): Promise<SignedInLearner | null> {
  const id = await userIdForToken(db, token, now);
  if (id === null) return null;
  const account = await getAccount(db, id);
  if (!account) return null;
  return { id, name: account.loginName ?? "", isOwner: account.isOwner };
}

/** This request's session token, or null. */
async function requestToken(): Promise<string | null> {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  return isWellFormedToken(value) ? value : null;
}

/** One session read per render of a page (the layout and the page share it). */
const currentUserId = cache(async (): Promise<string | null> => {
  const token = await requestToken();
  if (token === null) return null;
  const now = new Date();
  const id = await userIdForToken(getDb(), token, now);
  // the learner's profile row starts at their first signed-in request (plan B; one INSERT ... ON CONFLICT DO NOTHING per
  // request): a signed-in learner without one never reaches a page or route that reads it
  if (id !== null) await ensureProfile(getDb(), id, now);
  return id;
});

/** The signed-in learner's id. Throws NotSignedInError without a live session; a database failure is thrown as itself. */
export async function getCurrentUserId(): Promise<string> {
  const id = await currentUserId();
  if (id === null) throw new NotSignedInError();
  return id;
}

/** The signed-in learner (id, name, owner flag), or null when nobody is signed in. A database failure is thrown. */
export const getSignedInLearner = cache(async (): Promise<SignedInLearner | null> => {
  const id = await currentUserId();
  if (id === null) return null;
  const account = await getAccount(getDb(), id);
  if (!account) return null;
  return { id, name: account.loginName ?? "", isOwner: account.isOwner };
});

/**
 * The root layout's learner for the offline queue and the learner claim (docs/plans/login-plan.md F.2). On a public page
 * (the proxy marked it: /login, /~offline) it is null WITHOUT asking the database, so those pages never depend on it and the
 * offline page the worker stores carries nobody's name. A database failure is also null (logged): the queue then sends
 * nothing and keeps everything until the next page load.
 */
export async function layoutLearner(): Promise<QueueLearner | null> {
  if ((await requestHeaders()).get(GATE_HEADER) === "public") return null;
  try {
    const l = await getSignedInLearner();
    return l === null ? null : { id: l.id, name: l.name };
  } catch (e) {
    rethrowIfSignedOut(e);
    console.error("Cannot read the signed-in learner for this page:", e);
    return null;
  }
}
