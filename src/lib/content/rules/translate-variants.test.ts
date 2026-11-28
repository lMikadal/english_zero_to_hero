// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkPossessiveAccept, checkTimeOfDayAccept } from "./translate-variants";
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
