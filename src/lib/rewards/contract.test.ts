import { describe, expect, it } from "vitest";
import { GUESS_MAX_CHARS, MAX_PICTURES, PIECE_COST, PIECES_PER_PICTURE, POINTS_PER_CHECK_IN, POINTS_PER_LESSON } from "./config";
import { API_REWARDS, checkInRequestSchema, guessRequestSchema, pieceRequestSchema } from "./contract";

const ID = "8b7d1b6e-1c2a-4f5e-9a3b-0c1d2e3f4a5b";

describe("config (the owner's numbers, docs/PROGRESS.md)", () => {
  it("1 point per check-in, 5 per lesson, a piece costs 4, 9 pieces a picture, pictures 1..999, a guess of at most 40 characters", () => {
    expect([POINTS_PER_CHECK_IN, POINTS_PER_LESSON, PIECE_COST, PIECES_PER_PICTURE, MAX_PICTURES, GUESS_MAX_CHARS]).toEqual([1, 5, 4, 9, 999, 40]);
  });
});

describe("API_REWARDS", () => {
  it("names the three routes", () => {
    expect(API_REWARDS).toEqual({ checkIn: "/api/rewards/check-in", pieces: "/api/rewards/pieces", guess: "/api/rewards/guess" });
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
  it.each([[1, 0], [999, 8], [7, 4]])("accepts picture %i piece %i", (picture, piece) => {
    expect(pieceRequestSchema.safeParse({ id: ID, picture, piece }).success).toBe(true);
  });
  it.each([
    ["picture 0", { id: ID, picture: 0, piece: 0 }],
    ["picture 1000", { id: ID, picture: 1000, piece: 0 }],
    ["piece -1", { id: ID, picture: 1, piece: -1 }],
    ["piece 9", { id: ID, picture: 1, piece: 9 }],
    ["a fractional picture", { id: ID, picture: 1.5, piece: 0 }],
    ["a string piece", { id: ID, picture: 1, piece: "0" }],
    ["no id", { picture: 1, piece: 0 }],
    ["a cost from the client", { id: ID, picture: 1, piece: 0, cost: 0 }],
    ["the old shape (week instead of picture)", { id: ID, week: 1, piece: 0 }],
  ])("refuses %s", (_, body) => {
    expect(pieceRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe("guessRequestSchema", () => {
  it.each(["cat", " Cat. ", "ice cream", "x".repeat(40)])("accepts the guess %j", (guess) => {
    expect(guessRequestSchema.safeParse({ id: ID, picture: 1, guess }).success).toBe(true);
  });
  it.each([
    ["an empty guess", { id: ID, picture: 1, guess: "" }],
    ["a guess of spaces only", { id: ID, picture: 1, guess: "   " }],
    ["a guess over 40 characters", { id: ID, picture: 1, guess: "x".repeat(41) }],
    ["a number guess", { id: ID, picture: 1, guess: 5 }],
    ["picture 0", { id: ID, picture: 0, guess: "cat" }],
    ["picture 1000", { id: ID, picture: 1000, guess: "cat" }],
    ["no id", { picture: 1, guess: "cat" }],
    ["an unknown field", { id: ID, picture: 1, guess: "cat", correct: true }],
  ])("refuses %s", (_, body) => {
    expect(guessRequestSchema.safeParse(body).success).toBe(false);
  });
});
