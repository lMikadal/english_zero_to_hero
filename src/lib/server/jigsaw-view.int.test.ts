// @vitest-environment node
// getPictureView: what the jigsaw page will send to the client for one picture. The answer only after a right guess.
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { jigsawSolved, progress, user } from "@/db/schema";
import { cleanDatabase, connectTestDb } from "@/db/test-utils";
import type { JigsawPicture } from "@/lib/content/jigsaw-schema";
import { getPictureView } from "./jigsaw-view";
import { NOW, seedLocal } from "./test-helpers";

const { sql, db } = connectTestDb();
let userId: string;

const shapes = [{ d: "M 10 10 H 290 V 290 H 10 Z", stroke: "fg", fill: "none", width: 3 }] as JigsawPicture["shapes"];
/** Pictures 1 (cat) and 2 (dog) from day 1, picture 3 (fish) from day 3. */
const COLLECTION: JigsawPicture[] = [
  { n: 1, word: "cat", accept: ["cats"], meaningTh: "แมว", fromDay: 1, shapes },
  { n: 2, word: "dog", meaningTh: "หมา", fromDay: 1, shapes },
  { n: 3, word: "fish", meaningTh: "ปลา", fromDay: 3, shapes },
];
const view = (n: number, who = userId) => getPictureView(db, who, n, NOW, () => COLLECTION);
const done = (day: number) => db.insert(progress).values({ userId, day, status: "done", startedAt: NOW, completedAt: NOW });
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
  it("the current picture: shapes and n, no answer in the JSON", async () => {
    await done(1);
    const v = await view(1);
    expect(v).toEqual({ n: 1, solved: false, shapes });
    expect(JSON.stringify(v)).not.toMatch(/cat|แมว/);
  });
  it("a solved picture: with its word and meaning", async () => {
    await done(1);
    await solve(1);
    expect(await view(1)).toEqual({ n: 1, solved: true, word: "cat", meaningTh: "แมว", shapes });
    expect(await view(2)).toEqual({ n: 2, solved: false, shapes }); // now the current one
  });
  it("null for a later picture, even one whose lesson is done (no free look at it)", async () => {
    await done(1);
    await done(3);
    expect(await view(2)).toBeNull();
    expect(await view(3)).toBeNull();
  });
  it("null for a picture whose lesson is not done, until it is", async () => {
    expect(await view(1)).toBeNull(); // day 1 not done yet
    await done(1);
    await solve(1);
    await solve(2);
    expect(await view(3)).toBeNull();
    await done(3);
    expect(await view(3)).toEqual({ n: 3, solved: false, shapes });
  });
  it("another learner's solve does not reveal it", async () => {
    await done(1);
    await db.insert(user).values({ id: "other", name: "Other", email: "other@example.com" });
    await solve(1, "other");
    expect((await view(1))?.solved).toBe(false);
  });
  it("null for a number with no picture", async () => {
    await done(1);
    expect(await view(4)).toBeNull();
  });
});
