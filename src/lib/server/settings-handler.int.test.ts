// @vitest-environment node
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import { getProfile } from "@/db/queries/progress";
import { accentRequestSchema } from "@/lib/settings/contract";
import { handleSetAccent } from "./settings-handler";
import { NOW, seedLocal } from "./test-helpers";

const { sql, db } = connectTestDb();
let userId: string;
beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 5);
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("POST /api/settings/accent", () => {
  it("accepts only us or uk, and nothing else in the body", () => {
    expect(accentRequestSchema.safeParse({ accent: "uk" }).success).toBe(true);
    for (const bad of [{ accent: "au" }, {}, { accent: "uk", currentDay: 99 }, "uk", null]) expect(accentRequestSchema.safeParse(bad).success).toBe(false);
  });

  it("stores the accent on the learner's profile and changes nothing else; a repeat is the same answer", async () => {
    const before = await getProfile(db, userId);
    expect(before.accent).toBe("us");
    expect(await handleSetAccent({ accent: "uk" }, { db, userId, now: NOW })).toEqual({ status: 200, body: { accent: "uk" } });
    expect(await handleSetAccent({ accent: "uk" }, { db, userId, now: NOW })).toEqual({ status: 200, body: { accent: "uk" } });
    const after = await getProfile(db, userId);
    expect({ ...after, updatedAt: null }).toEqual({ ...before, accent: "uk", updatedAt: null });
  });

  it("refuses a bad body without writing", async () => {
    expect(await handleSetAccent({ accent: "au" }, { db, userId, now: NOW })).toEqual({ status: 400, body: { error: "invalid_body" } });
    expect((await getProfile(db, userId)).accent).toBe("us");
  });
});
