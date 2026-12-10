import { describe, expect, it } from "vitest";
import { PICTURE_WEEKS, PIECE_COST, PIECES_PER_PICTURE, POINTS_PER_CHECK_IN, POINTS_PER_LESSON } from "./config";
import { API_REWARDS, checkInRequestSchema, pieceRequestSchema } from "./contract";

const ID = "8b7d1b6e-1c2a-4f5e-9a3b-0c1d2e3f4a5b";

describe("config (the owner's numbers, docs/PROGRESS.md)", () => {
  it("1 point per check-in, 5 per lesson, a piece costs 4, 9 pieces a picture, 53 weeks", () => {
    expect([POINTS_PER_CHECK_IN, POINTS_PER_LESSON, PIECE_COST, PIECES_PER_PICTURE, PICTURE_WEEKS]).toEqual([1, 5, 4, 9, 53]);
  });
});

describe("API_REWARDS", () => {
  it("names the two routes", () => {
    expect(API_REWARDS).toEqual({ checkIn: "/api/rewards/check-in", pieces: "/api/rewards/pieces" });
  });
});

describe("checkInRequestSchema", () => {
  it("accepts an id and an ISO time with an offset", () => {
    expect(checkInRequestSchema.safeParse({ id: ID, checkedInAt: "2026-12-10T08:00:00+07:00" }).success).toBe(true);
    expect(checkInRequestSchema.safeParse({ id: ID, checkedInAt: "2026-12-10T01:00:00.000Z" }).success).toBe(true);
  });
  it.each([
    ["no id", { checkedInAt: "2026-12-10T01:00:00Z" }],
    ["not a uuid", { id: "abc", checkedInAt: "2026-12-10T01:00:00Z" }],
    ["no time", { id: ID }],
    ["a date only", { id: ID, checkedInAt: "2026-12-10" }],
    ["a time without offset", { id: ID, checkedInAt: "2026-12-10T01:00:00" }],
    ["an absurd year", { id: ID, checkedInAt: "3026-12-10T01:00:00Z" }],
    ["an unknown field", { id: ID, checkedInAt: "2026-12-10T01:00:00Z", points: 100 }],
  ])("refuses %s", (_, body) => {
    expect(checkInRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe("pieceRequestSchema", () => {
  it.each([[1, 0], [53, 8], [7, 4]])("accepts week %i piece %i", (week, piece) => {
    expect(pieceRequestSchema.safeParse({ id: ID, week, piece }).success).toBe(true);
  });
  it.each([
    ["week 0", { id: ID, week: 0, piece: 0 }],
    ["week 54", { id: ID, week: 54, piece: 0 }],
    ["piece -1", { id: ID, week: 1, piece: -1 }],
    ["piece 9", { id: ID, week: 1, piece: 9 }],
    ["a fractional week", { id: ID, week: 1.5, piece: 0 }],
    ["a string piece", { id: ID, week: 1, piece: "0" }],
    ["no id", { week: 1, piece: 0 }],
    ["a cost from the client", { id: ID, week: 1, piece: 0, cost: 0 }],
  ])("refuses %s", (_, body) => {
    expect(pieceRequestSchema.safeParse(body).success).toBe(false);
  });
});
