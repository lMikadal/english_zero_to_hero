// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import type { LoadedLesson } from "../loader";
import { buildContext } from "./context";
import { checkBeforeSpeakingOrder, checkAsleepSleepingAccept } from "./instruction-order";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const bank = [vocabItem({ id: "v-cat" })];
const free = (th: string): Exercise => ({ id: exId(270, "write", 5), type: "free_write", instruction: { th }, prompt: "Write.", minWords: 20 }) as Exercise;
const say = (n: number): Exercise => ({ id: exId(270, "speak", n), type: "repeat_after_me", instruction, text: "Hello." });
const lessonWith = (order: ("speaking" | "writing")[], th: string): LoadedLesson => {
  const l = lessonFile(270, [], []);
  l.lesson.sections = order.map((skill, i) => ({ skill, title: { en: skill, th: "ส่วน" }, exercises: [skill === "writing" ? free(th) : say(i + 1)] }));
  return l;
};
const runOrder = (order: ("speaking" | "writing")[], th: string) => checkBeforeSpeakingOrder(buildContext(data([lessonWith(order, th)], [vocabFile(bank)])));

describe("before-speaking-order (warning): an instruction that says ก่อนพูด must not come after the speaking section", () => {
  it("warns when the item is in a section after speaking", () => {
    const out = runOrder(["speaking", "writing"], "เขียนเรื่องของคุณก่อนพูด (6–8 ประโยค)");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "before-speaking-order", severity: "warning" });
  });
  it("is quiet when the item comes before speaking, or says something else", () => {
    expect(runOrder(["writing", "speaking"], "เขียนเรื่องของคุณก่อนพูด")).toEqual([]);
    expect(runOrder(["speaking", "writing"], "เขียนเรื่องที่คุณเพิ่งเล่า")).toEqual([]);
  });
});

const tr = (th: string, accept: string[]): Exercise => ({ id: exId(262, "write", 3), type: "translate_th_en", instruction, th, accept }) as Exercise;
const runAsleep = (ex: Exercise) => checkAsleepSleepingAccept(buildContext(data([lessonFile(262, [], [ex])], [vocabFile(bank)])));

describe("asleep-sleeping-accept (warning): Thai หลับอยู่ with an asleep accept must also accept sleeping", () => {
  it("warns when no accept has sleeping", () => {
    const out = runAsleep(tr("แมวหลับอยู่บนโซฟา", ["The cat is asleep on the sofa"]));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "asleep-sleeping-accept", severity: "warning" });
  });
  it("is quiet with a sleeping accept, without หลับอยู่, or without asleep", () => {
    expect(runAsleep(tr("แมวหลับอยู่บนโซฟา", ["The cat is asleep on the sofa", "The cat is sleeping on the sofa"]))).toEqual([]);
    expect(runAsleep(tr("แมวนอนหลับ", ["The cat is asleep"]))).toEqual([]);
    expect(runAsleep(tr("แมวหลับอยู่", ["The cat is sleeping"]))).toEqual([]);
  });
});
