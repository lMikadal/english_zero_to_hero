// Thai names the progress page shows for levels and weak points. Pure: lookups for words and sounds come in as functions.
import type { Skill } from "@/db/schema";
import type { ExerciseType } from "@/lib/content/schema";
import type { EstimatedLevel } from "./cefr";
import type { Weakness } from "./weakness";

export const cefrLabel = (level: EstimatedLevel): string => (level === "preA1" ? "Pre-A1" : level);

export const EXERCISE_TYPE_LABEL_TH: Record<ExerciseType, string> = {
  phoneme_intro: "แนะนำเสียง",
  minimal_pair: "ฟังแยกเสียงที่คล้ายกัน",
  repeat_after_me: "พูดตาม",
  listen_choose: "ฟังแล้วเลือกคำตอบ",
  dictation: "เขียนตามคำบอก",
  shadowing: "พูดพร้อมเสียงต้นฉบับ",
  speak_answer: "พูดตอบคำถาม",
  roleplay: "บทสนทนาสมมติ",
  read_passage: "อ่านเรื่องแล้วตอบคำถาม",
  arrange_words: "เรียงคำเป็นประโยค",
  fill_blank: "เติมคำในช่องว่าง",
  translate_th_en: "แปลไทยเป็นอังกฤษ",
  free_write: "เขียนอิสระ",
  vocab_match: "จับคู่คำศัพท์",
  spell_word: "สะกดคำ",
  use_in_sentence: "แต่งประโยคจากคำ",
  grammar_note: "หลักไวยากรณ์",
};

export const SKILL_LABEL_TH: Record<Skill, string> = {
  pronunciation: "การออกเสียง",
  listening: "การฟัง",
  speaking: "การพูด",
  reading: "การอ่าน",
  writing: "การเขียน",
  vocabulary: "คำศัพท์",
};

/** `stress` and `intonation` are prosody codes, not phonemes (docs/PROGRESS.md, note on week 9). */
const PROSODY_LABEL_TH: Record<string, string> = { stress: "การเน้นเสียง", intonation: "เสียงสูงต่ำ" };

export type WeakPointLookups = {
  /** The English word of a vocab id, or null when it is not in the bank. */
  word(vocabId: string): string | null;
  /** The IPA a lesson gives for a phoneme code (`phoneme_intro.ipa`), or null. */
  ipa(code: string): string | null;
};

/** `th` is the Thai part; `en` is an English word to show after it (marked lang="en"), or null. */
export type WeakPointLabel = { th: string; en: string | null };

const has = <K extends string>(record: Record<K, string>, key: string): key is K => Object.hasOwn(record, key);

export function weakPointLabel(w: Weakness, lookups: WeakPointLookups): WeakPointLabel {
  switch (w.angle) {
    case "phoneme": {
      const code = w.key.slice("phoneme:".length);
      if (has(PROSODY_LABEL_TH, code)) return { th: PROSODY_LABEL_TH[code], en: null };
      return { th: `เสียง ${lookups.ipa(code) ?? code}`, en: null };
    }
    case "vocab": {
      const id = w.key.slice("vocab:".length);
      const word = lookups.word(id);
      return word ? { th: "คำว่า", en: word } : { th: `คำว่า ${id}`, en: null };
    }
    case "exerciseType":
      return { th: has(EXERCISE_TYPE_LABEL_TH, w.key) ? EXERCISE_TYPE_LABEL_TH[w.key] : w.key, en: null };
    case "skill":
      return { th: `ทักษะ${has(SKILL_LABEL_TH, w.key) ? SKILL_LABEL_TH[w.key] : ` ${w.key}`}`, en: null };
  }
}
