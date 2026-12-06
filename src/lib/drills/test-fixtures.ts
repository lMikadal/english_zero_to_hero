// Small lessons for the drill tests (not a test file itself).
import type { Exercise, Section } from "@/lib/content/schema";
import type { FinishedLesson } from "./pools";

const pad = (n: number) => String(n).padStart(3, "0");
const pad2 = (n: number) => String(n).padStart(2, "0");

export const dictation = (day: number, n: number): Exercise => ({
  id: `d${pad(day)}-listen-${pad2(n)}`, type: "dictation", instruction: { th: "ฟังแล้วพิมพ์" }, audioText: `Sentence ${day} ${n}`,
});
export const choose = (day: number, n: number): Exercise => ({
  id: `d${pad(day)}-listen-${pad2(n)}`, type: "listen_choose", instruction: { th: "ฟังแล้วเลือก" }, audioText: "Hello",
  question: { en: "What?", th: "อะไร" }, choices: ["Hello", "Bye"], answer: 0,
});
export const repeat = (day: number, n: number): Exercise => ({
  id: `d${pad(day)}-speak-${pad2(n)}`, type: "repeat_after_me", instruction: { th: "พูดตาม" }, text: "Hello",
});
export const intro = (day: number, n: number): Exercise => ({
  id: `d${pad(day)}-pron-${pad2(n)}`, type: "phoneme_intro", instruction: { th: "เสียง" }, phoneme: "ae", ipa: "æ", tipTh: "อ้าปาก", examples: ["cat"],
});
export const freeWrite = (day: number, n: number): Exercise => ({
  id: `d${pad(day)}-write-${pad2(n)}`, type: "free_write", instruction: { th: "เขียน" }, prompt: "Write", minWords: 5,
});

export const section = (skill: Section["skill"], exercises: Exercise[]): Section => ({ skill, title: { en: skill, th: `ส่วน ${skill}` }, exercises });

/** A finished lesson of `day` with `n` dictations in a listening section (ids dXXX-listen-01..n). */
export const dictationLesson = (day: number, n: number): FinishedLesson => ({
  day,
  lesson: { sections: [section("listening", Array.from({ length: n }, (_, i) => dictation(day, i + 1)))], vocab: [] },
});
