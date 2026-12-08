// POST /api/settings/accent: the learner's accent for spoken English and for the IPA of words (profiles.accent). Writes that
// one column. Setting a value is idempotent (the last choice wins), so it carries no dedupe id and does not go through the
// offline queue: offline, the picker says it was not saved.
import { eq } from "drizzle-orm";
import { profiles } from "@/db/schema";
import { accentRequestSchema, type AccentResponse } from "@/lib/settings/contract";
import type { HandlerDeps, HandlerResult } from "./attempts-handler";

export async function handleSetAccent(body: unknown, { db, userId, now }: HandlerDeps): Promise<HandlerResult<AccentResponse>> {
  const parsed = accentRequestSchema.safeParse(body);
  if (!parsed.success) return { status: 400, body: { error: "invalid_body" } };
  const { accent } = parsed.data;
  const rows = await db.update(profiles).set({ accent, updatedAt: now }).where(eq(profiles.userId, userId)).returning({ accent: profiles.accent });
  if (rows.length === 0) throw new Error(`no profile for user ${userId}`);
  return { status: 200, body: { accent } };
}
