// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkBlankChoices, HINT_MAPPINGS } from "./blank-choices";
import { data, exId, lessonFile, vocabFile, vocabItem } from "./test-support";

const fb = (th: string, text: string, answer: string[]): Exercise => ({ id: exId(114, "write", 2), type: "fill_blank", instruction: { th }, text, answer }) as Exercise;
const run = (ex: Exercise) => checkBlankChoices(buildContext(data([lessonFile(114, [], [ex])], [vocabFile([vocabItem({ id: "v-cat" })])])));

describe("blank-choices (warning): a Thai hint with several English answers must name the English choices", () => {
  it("keeps the mapping as data", () => {
    expect(HINT_MAPPINGS.map((m) => m.thai)).toEqual(["ห้าม", "ต้อง", "จะ", "เริ่ม", "กลับมาถึง"]);
  });
  it("warns for a ห้าม / ต้อง / จะ blank whose hint names no English word", () => {
    for (const [th, text, answer] of [
      ["เติมคำ (ต้อง; ห้าม)", "You ___ stop at the sign. You ___ cross the road.", ["must", "mustn't"]],
      ["เติมคำ (ห้าม; ไม่ต้อง)", "You ___ make noise. You ___ have to pay.", ["mustn't", "don't"]],
      ["เติมคำ (จะ)", "I ___ help you.", ["will"]],
    ] as const) {
      const out = run(fb(th, text, [...answer]));
      expect(out, th).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "blank-choices", severity: "warning" });
    }
  });
  it("is quiet when the instruction names the English choices, or the context leaves one answer", () => {
    expect(run(fb("เติมคำด้วย must หรือ mustn't (ต้อง; ห้าม)", "You ___ stop at the sign. You ___ cross the road.", ["must", "mustn't"]))).toEqual([]);
    expect(run(fb("เติมคำด้วย mustn't หรือ don't (ห้าม; ไม่ต้อง)", "You ___ make noise. You ___ have to pay.", ["mustn't", "don't"]))).toEqual([]);
    expect(run(fb("เติมคำ (ต้อง; ไม่ต้อง)", "She ___ to iron. He ___ have to sweep.", ["has", "doesn't"]))).toEqual([]);
    expect(run(fb("เติมคำ (แผน; จะ)", "I am ___ to swim tomorrow.", ["going"]))).toEqual([]);
  });
  it("is quiet for hints that are not in the table and for answers outside the mapping", () => {
    expect(run(fb("เติมคำ (ควร; ไม่ควร)", "You ___ sleep early. You ___ run.", ["should", "shouldn't"]))).toEqual([]);
    expect(run(fb("เติมคำ (ห้าม)", "The sign ___ danger.", ["says"]))).toEqual([]);
  });
});

describe("blank-choices: เริ่ม (start / begin) and กลับมาถึง (get back / come back) (review PR #106)", () => {
  it("warns when the hint names no English verb", () => {
    for (const [th, text, answer] of [
      ["เติมกริยา (สอน: present perfect; เริ่ม: อดีต)", "Rose has ___ English for six years. Last year she ___ a new class.", ["taught", "started"]],
      ["เติมกริยาอดีตของกริยาวลี (ไปเที่ยว; กลับมาถึง)", "We ___ away. We ___ back home on Sunday.", ["went", "got"]],
    ] as const) expect(run(fb(th, text, [...answer])), th).toHaveLength(1);
  });
  it("is quiet when the instruction names the verb", () => {
    for (const [th, text, answer] of [
      ["เติมกริยา (สอน: present perfect; เริ่ม: ใช้ start ในรูปอดีต)", "Last year she ___ a new class.", ["started"]],
      ["เติมกริยาอดีตของกริยาวลี (ไปเที่ยว: go away; กลับมาถึง: get back)", "We ___ back home on Sunday.", ["got"]],
    ] as const) expect(run(fb(th, text, [...answer])), th).toEqual([]);
  });
});

