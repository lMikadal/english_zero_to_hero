// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkEllipticalAccept, checkSynonymComparativeAccept, checkPossessiveAccept, checkTimeOfDayAccept } from "./translate-variants";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const tr = (th: string, accept: string[]): Exercise => ({ id: exId(89, "write", 3), type: "translate_th_en", instruction, th, accept } as Exercise);
const ctx = (ex: Exercise) => buildContext(data([lessonFile(89, [], [ex])], [vocabFile([vocabItem({ id: "v-cat" })])]));

describe("time-of-day-accept (warning): โมง / นาฬิกา needs both 'at nine' and 'at nine o'clock'", () => {
  it("warns when only one form is accepted", () => {
    expect(checkTimeOfDayAccept(ctx(tr("ลุกจากเตียงตอนเก้าโมง", ["Leo got up at nine"])))).toHaveLength(1);
    expect(checkTimeOfDayAccept(ctx(tr("ลุกจากเตียงตอนเก้าโมง", ["Leo got up at nine o'clock"])))).toHaveLength(1);
    expect(checkTimeOfDayAccept(ctx(tr("ตื่นตอนหกนาฬิกา", ["I wake up at six"])))[0]).toMatchObject({ rule: "time-of-day-accept", severity: "warning" });
  });
  it("is quiet with both forms, or without a clock time in the Thai", () => {
    expect(checkTimeOfDayAccept(ctx(tr("ลุกจากเตียงตอนเก้าโมง", ["Leo got up at nine", "Leo got up at nine o'clock"])))).toEqual([]);
    expect(checkTimeOfDayAccept(ctx(tr("ลีโอตื่นเช้า", ["Leo got up at nine"])))).toEqual([]);
    expect(checkTimeOfDayAccept(ctx(tr("ตอนเก้าโมงครึ่ง", ["It is half past nine"])))).toEqual([]);
  });
});

describe("possessive-accept (warning): her / his / their / its + noun with no ของ in the Thai also needs 'the + noun'", () => {
  it("warns when no accept uses the article", () => {
    const out = checkPossessiveAccept(ctx(tr("เพื่อนบ้านขายรถ", ["Our neighbour sold her car", "The neighbour sold her car"])));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "possessive-accept", severity: "warning" });
  });
  it("is quiet with the article variant, with ของ in the Thai, and for my / our / your (first and second person are implicit in Thai)", () => {
    expect(checkPossessiveAccept(ctx(tr("เพื่อนบ้านขายรถ", ["The neighbour sold her car", "The neighbour sold the car"])))).toEqual([]);
    expect(checkPossessiveAccept(ctx(tr("เพื่อนบ้านขายรถของเธอ", ["The neighbour sold her car"])))).toEqual([]);
    expect(checkPossessiveAccept(ctx(tr("แม่ปวดหัว", ["My mother had a headache"])))).toEqual([]);
  });
});

describe("elliptical-accept (warning): 'than Ray's bike' also accepts 'than Ray's'", () => {
  it("warns when no accept drops the repeated noun", () => {
    const out = checkEllipticalAccept(ctx(tr("จักรยานของลีโอเร็วกว่าจักรยานของเรย์", ["Leo's bike is faster than Ray's bike"])));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "elliptical-accept", severity: "warning" });
  });
  it("is quiet with the elliptical form, and without a possessive after than", () => {
    expect(checkEllipticalAccept(ctx(tr("จักรยานของลีโอเร็วกว่าจักรยานของเรย์", ["Leo's bike is faster than Ray's bike", "Leo's bike is faster than Ray's"])))).toEqual([]);
    expect(checkEllipticalAccept(ctx(tr("ลีโอสูงกว่าเรย์", ["Leo is taller than Ray"])))).toEqual([]);
  });
});

describe("synonym-comparative-accept (warning): เย็นกว่า / หนาวกว่า accept cooler and colder", () => {
  it("warns when only one of the two is accepted", () => {
    const out = checkSynonymComparativeAccept(ctx(tr("เชียงใหม่เย็นกว่ากรุงเทพฯ", ["Chiang Mai is cooler than Bangkok"])));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "synonym-comparative-accept", severity: "warning" });
    expect(checkSynonymComparativeAccept(ctx(tr("เชียงใหม่หนาวกว่ากรุงเทพฯ", ["Chiang Mai is colder than Bangkok"])))).toHaveLength(1);
  });
  it("is quiet with both, and for prompts without the Thai cue", () => {
    expect(checkSynonymComparativeAccept(ctx(tr("เชียงใหม่เย็นกว่ากรุงเทพฯ", ["Chiang Mai is cooler than Bangkok", "Chiang Mai is colder than Bangkok"])))).toEqual([]);
    expect(checkSynonymComparativeAccept(ctx(tr("ห้องนี้สะอาดกว่า", ["This room is cleaner"])))).toEqual([]);
  });
});

describe("possessive-accept (review PR 123): her + a body part after injure / hurt / break / cut keeps the possessive", () => {
  it("does not ask for the ankle in Nan injured her ankle", () => {
    expect(checkPossessiveAccept(ctx(tr("แนนทำข้อเท้าบาดเจ็บที่ยิม", ["Nan injured her ankle at the gym"])))).toEqual([]);
    expect(checkPossessiveAccept(ctx(tr("แนนเจ็บเข่า", ["Nan hurt her knee"])))).toEqual([]);
  });
});
