// Small lessons for the drill tests (not a test file itself).
import type { Exercise, PhonemeDrill, PhonemeDrillExercise, Section } from "@/lib/content/schema";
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

/**
 * A sound drill file for code `th` with `graded` minimal pairs / listen items and `say` repeats, difficulties 1, 2, 3 in turn
 * (ids pth-pair-NN, pth-listen-NN, pth-say-NN). The words are placeholders: the drill code does not read them.
 */
export function phonemeDrillFixture(graded: number, say: number): PhonemeDrill {
  const exercises: PhonemeDrillExercise[] = [];
  for (let i = 1; i <= graded; i++) {
    const difficulty = ((i - 1) % 3) + 1;
    exercises.push(
      i % 2
        ? { id: `pth-pair-${pad2(i)}`, type: "minimal_pair", instruction: { th: "ฟังแล้วเลือก" }, phonemes: ["th"], difficulty, pairs: [{ a: `th${i}`, b: `t${i}`, answer: "a" }] }
        : { id: `pth-listen-${pad2(i)}`, type: "listen_choose", instruction: { th: "ฟังแล้วเลือก" }, phonemes: ["th"], difficulty, audioText: `th${i}`, question: { en: "Which?", th: "คำไหน" }, choices: [`th${i}`, `t${i}`], answer: 0 },
    );
  }
  for (let i = 1; i <= say; i++) {
    exercises.push({ id: `pth-say-${pad2(i)}`, type: "repeat_after_me", instruction: { th: "พูดตาม" }, phonemes: ["th"], difficulty: ((i - 1) % 3) + 1, text: `th${i}` });
  }
  return { phoneme: "th", ipa: "/θ/", title: { en: "The sound /θ/", th: "เสียง /θ/" }, tipTh: "แลบลิ้น", exercises };
}

/** A finished lesson of `day` that introduces sound `code` (phoneme_intro), plus one dictation. */
export const soundLesson = (day: number, code: string): FinishedLesson => ({
  day,
  lesson: {
    sections: [section("pronunciation", [{ id: `d${pad(day)}-pron-01`, type: "phoneme_intro", instruction: { th: "เสียง" }, phoneme: code, ipa: "/θ/", tipTh: "ลิ้น", examples: ["three"] }, dictation(day, 2)])],
    vocab: [],
  },
});
