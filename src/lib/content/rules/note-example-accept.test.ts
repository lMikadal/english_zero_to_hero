// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkNoteExampleAccept, NOTE_EXAMPLE_ACCEPT_PENDING } from "./note-example-accept";
import { data, exId, instruction, lessonFile, vocabFile } from "./test-support";

const note = (day: number, examples: { en: string; th: string }[]): Exercise => ({ id: exId(day, "listen"), type: "grammar_note", instruction, titleTh: "ก", bodyTh: "ข", examples, structures: ["x"] });
const tr = (day: number, th: string, accept: string[], extra: object = {}): Exercise => ({ id: exId(day, "write", 4), type: "translate_th_en", instruction, th, accept, ...extra }) as Exercise;
const run = (...lessons: [number, Exercise[]][]) => checkNoteExampleAccept(buildContext(data(lessons.map(([day, exs]) => lessonFile(day, [], exs)), [vocabFile([])])));
const JAPAN = "คุณเคยไปญี่ปุ่นไหม";

describe("note-example-accept (error): a card example whose Thai is a translate prompt of the same week must be an accepted answer", () => {
  it("flags the PR #91 case: the d181 card teaches 'Have you ever visited Japan?' but d177-write-04 does not accept it", () => {
    const out = run([177, [tr(177, JAPAN, ["Have you ever been to Japan", "Did you ever go to Japan"])]], [181, [note(181, [{ en: "Have you ever visited Japan?", th: JAPAN }])]]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "note-example-accept", file: "content/lessons/day-177.json", id: "d177-write-04" });
    expect(out[0].severity).toBeUndefined();
    expect(out[0].message).toContain("Have you ever visited Japan?");
    expect(out[0].message).toContain("d181-listen-01");
  });
  it("is quiet when the example is accepted after the grader's normalisation (case, punctuation, contractions)", () => {
    expect(run([177, [tr(177, JAPAN, ["Have you ever been to Japan", "have you ever visited japan"]), note(177, [{ en: "Have you ever visited Japan?", th: JAPAN }])]])).toEqual([]);
    expect(run([177, [tr(177, "ฉันไม่ทำอาหาร", ["I do not cook"]), note(177, [{ en: "I don't cook.", th: "ฉันไม่ทำอาหาร" }])]])).toEqual([]);
  });
  it("a strict item is compared without folding contractions", () => {
    expect(run([177, [tr(177, "ฉันไม่ทำอาหาร", ["I do not cook"], { strict: true }), note(177, [{ en: "I don't cook.", th: "ฉันไม่ทำอาหาร" }])]])).toHaveLength(1);
  });
  it("only pairs a card with a prompt of the same week, and only when the Thai is identical", () => {
    expect(run([170, [tr(170, JAPAN, ["Have you ever been to Japan"])]], [181, [note(181, [{ en: "Have you ever visited Japan?", th: JAPAN }])]])).toEqual([]); // week 25 vs week 26
    expect(run([177, [tr(177, JAPAN, ["Have you ever been to Japan"]), note(177, [{ en: "Have you ever visited Japan?", th: `${JAPAN} (ประสบการณ์)` }])]])).toEqual([]);
  });
  it("reports every prompt that shares the Thai", () => {
    const out = run([177, [tr(177, JAPAN, ["Have you ever been to Japan"]), note(177, [{ en: "Have you ever visited Japan?", th: JAPAN }])]], [181, [{ ...tr(181, JAPAN, ["Have you been to Japan"]), id: exId(181, "write", 2) } as Exercise]]);
    expect(out.map((p) => p.id)).toEqual(["d177-write-04", "d181-write-02"]);
  });
});

describe("note-example-accept: no merged day is exempt any more (NOTE_EXAMPLE_ACCEPT_PENDING is empty)", () => {
  it("d115-write-04 without the card's sentence is an error like any other item", () => {
    expect(NOTE_EXAMPLE_ACCEPT_PENDING).toEqual([]);
    const th = "คุณไม่ต้องกวาดพื้น";
    const out = run([115, [tr(115, th, ["You don't have to sweep the floor"]), note(115, [{ en: "You don't have to sweep.", th }])]]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "note-example-accept", id: "d115-write-04" });
    expect(out[0]?.severity).not.toBe("warning");
  });
});
