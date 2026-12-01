import { describe, expect, it } from "vitest";
import type { Exercise } from "@/lib/content/schema";
import { isPlayable, MAX_ROLEPLAY_REPLY_CHARS, ROLEPLAY_MAX_GOALS, ROLEPLAY_MAX_TURNS, ROLEPLAY_MIN_TURNS } from "./roleplay";

const bi = { en: "Hello.", th: "สวัสดี" };
const base = { id: "d151-speak-04", type: "roleplay" as const, instruction: { th: "ฝึกสนทนา" }, scenario: bi, aiRole: "a friend", goals: [bi] };
const turn = { partner: { en: "Hello!" }, sample: { en: "Hi!", th: "สวัสดี" } };

describe("roleplay limits (one place: the lesson schema, the attempts contract, the grader, the player and the validator read these)", () => {
  it("3 to 5 turns, at most 6 goals, a typed reply of at most 200 characters", () => {
    expect([ROLEPLAY_MIN_TURNS, ROLEPLAY_MAX_TURNS, ROLEPLAY_MAX_GOALS, MAX_ROLEPLAY_REPLY_CHARS]).toEqual([3, 5, 6, 200]);
  });
});

describe("isPlayable: can this exercise be played in this version?", () => {
  it("a roleplay with scripted turns is; one without turns (the future AI mode) is not, so nothing half-works", () => {
    expect(isPlayable({ ...base, turns: [turn, turn, turn] } as Exercise)).toBe(true);
    expect(isPlayable(base as Exercise)).toBe(false);
  });
  it("every other type is left to the registry: playable as far as this check knows", () => {
    expect(isPlayable({ id: "d001-listen-02", type: "dictation", instruction: { th: "ก" }, audioText: "Hi." })).toBe(true);
  });
});
