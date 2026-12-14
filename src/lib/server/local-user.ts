// The owner's learner (docs/plans/login-plan.md B, L6): id `local`, the single learner from before login, with all its data.
// No Next.js imports: the account commands (scripts/users.ts, bundled into users.mjs) use it.
import { profiles, user } from "@/db/schema";
import type { Db, DbOrTx } from "@/db/types";
import { localDate } from "@/lib/progress/dates";
import { DEFAULT_TIME_ZONE } from "@/lib/progress/config";

export const LOCAL_USER_ID = "local";

/**
 * Makes sure the local user and its profile exist (start date = today in Asia/Bangkok, day 1) and returns the id.
 * Safe under concurrent first calls: both inserts are ON CONFLICT DO NOTHING, so racers converge on one row each.
 * Since login is enforced, ONLY the owner's terminal command (user-owner, src/lib/auth/user-commands.ts) and the test
 * fixtures call it: a request never creates a learner (src/lib/server/current-user.test.ts keeps it so).
 */
export async function ensureLocalUser(db: Db, now: Date = new Date()): Promise<string> {
  await db.transaction(async (tx) => {
    await tx
      .insert(user)
      .values({ id: LOCAL_USER_ID, name: "Learner", email: "local@local.invalid" })
      .onConflictDoNothing();
    await ensureProfile(tx, LOCAL_USER_ID, now);
  });
  return LOCAL_USER_ID;
}

/**
 * The learner's profile row (start date = today in Asia/Bangkok, day 1) when there is none yet; nothing when there is.
 * docs/plans/login-plan.md B: a learner's profile starts at their first sign-in. getCurrentUserId() calls this once per
 * request for the signed-in learner (one INSERT ... ON CONFLICT DO NOTHING, as the old per-request ensureLocalUser did), so
 * a signed-in learner without a row never reaches a page that reads it.
 */
export async function ensureProfile(db: DbOrTx, userId: string, now: Date = new Date()): Promise<void> {
  await db
    .insert(profiles)
    .values({ userId, startDate: localDate(now, DEFAULT_TIME_ZONE), currentDay: 1, timezone: DEFAULT_TIME_ZONE })
    .onConflictDoNothing();
}

