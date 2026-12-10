// @vitest-environment node
// getPictureView: what the jigsaw page will send to the client for one picture. The answer only after a right guess.
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { jigsawSolved, user } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import type { JigsawPicture } from "@/lib/content/jigsaw-schema";
import { getPictureView } from "./jigsaw-view";
import { NOW, seedLocal } from "./test-helpers";

const { sql, db } = connectTestDb();
let userId: string;

const shapes = [{ d: "M 10 10 H 290 V 290 H 10 Z", stroke: "fg", fill: "none", width: 3 }] as JigsawPicture["shapes"];
const COLLECTION: JigsawPicture[] = [
  { n: 1, word: "cat", accept: ["cats"], meaningTh: "แมว", fromDay: 1, shapes },
  { n: 2, word: "dog", meaningTh: "หมา", fromDay: 1, shapes },
];
const view = (n: number, who = userId) => getPictureView(db, who, n, () => COLLECTION);
const solve = (picture: number, who = userId) => db.insert(jigsawSolved).values({ userId: who, picture, id: randomUUID(), piecesOpen: 0, solvedAt: NOW });

beforeEach(async () => {
  await cleanDatabase(sql);
  userId = await seedLocal(db, 1);
});
afterAll(async () => {
  await cleanDatabase(sql);
  await sql.end();
});

describe("getPictureView", () => {
  it("an unsolved picture: shapes and n, no answer in the JSON", async () => {
    const v = await view(1);
    expect(v).toEqual({ n: 1, solved: false, shapes });
    expect(JSON.stringify(v)).not.toMatch(/cat|แมว/);
  });
  it("a solved picture: with its word and meaning", async () => {
    await solve(1);
    expect(await view(1)).toEqual({ n: 1, solved: true, word: "cat", meaningTh: "แมว", shapes });
    expect(await view(2)).toEqual({ n: 2, solved: false, shapes });
  });
  it("another learner's solve does not reveal it", async () => {
    await db.insert(user).values({ id: "other", name: "Other", email: "other@example.com" });
    await solve(1, "other");
    expect((await view(1))?.solved).toBe(false);
  });
  it("null for a number with no picture", async () => {
    expect(await view(3)).toBeNull();
  });
});
