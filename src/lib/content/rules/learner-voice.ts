// Rule "learner-sample-voice" (ERROR): the learner's own Thai lines speak with ONE voice. The owner decided "ปรับให้เหมือนกัน"
// (2026-12-06); the count over days 1-365 and the 12 checkpoints chose ฉัน / ค่ะ / คะ (205 learner lines against 28 with ผม / ครับ;
// docs/FINDINGS.md). So a learner line must not use the other voice: the particle ครับ, or ผม as the pronoun "I".
// Read (LEARNER_VOICE_FIELDS, nothing else): roleplay turns[].sample.th (what the learner says) and use_in_sentence samples[].th (the
// learner's model sentence). NOT read: partner lines (another character keeps the particles that fit them), translate_th_en prompts
// (ฉัน there is a neutral "I" of someone's sentence), grammar card examples, titles and instructions.
// ผม is also "hair": it is skipped before a hair word (ผมยาว, ผมของฉัน, ผมสั้น ...) and after one (ตัดผม, สระผม, ทรงผม ...).
// คะ needs no word-boundary handling here because this rule never flags the chosen voice (ลงคะแนน has คะ but is not a particle).
import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const LEARNER_SAMPLE_VOICE_RULE = "learner-sample-voice";
export const LEARNER_VOICE_FIELDS = ["roleplay turns[].sample.th", "use_in_sentence samples[].th"] as const;

const HAIR_AFTER = /^(?:ของ|ยาว|สั้น|สี|หยิก|ตรง|ร่วง|หงอก|เปียก|ยุ่ง|หนา|บาง|เส้น|ดำ|ขาว|น้ำตาล)/;
const HAIR_BEFORE = /(?:ตัด|สระ|หวี|ทำ|ย้อม|เป่า|ทรง|มัด|ช่างตัด|เส้น)$/;

/** The other voice in one learner line: "ครับ", "ผม" (the pronoun), or null. */
export function otherVoice(th: string): string | null {
  if (th.includes("ครับ")) return "ครับ";
  for (const m of th.matchAll(/ผม/g)) {
    const before = th.slice(0, m.index), after = th.slice(m.index + 2);
    if (!HAIR_AFTER.test(after) && !HAIR_BEFORE.test(before)) return "ผม";
  }
  return null;
}

export function checkLearnerSampleVoice(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        const lines: [string, string][] = ex.type === "roleplay" ? (ex.turns ?? []).map((t, i) => [`turns[${i}].sample.th`, t.sample.th])
          : ex.type === "use_in_sentence" ? (ex.samples ?? []).map((s, i) => [`samples[${i}].th`, s.th]) : [];
        for (const [field, th] of lines) {
          const word = otherVoice(th);
          if (word) problems.push({ rule: LEARNER_SAMPLE_VOICE_RULE, file, id: ex.id, message: `${field} "${th}" uses "${word}": the learner's own Thai lines use one voice, ฉัน / ค่ะ / คะ (owner's decision 2026-12-06). Write ฉัน for ผม, ค่ะ for ครับ in a statement and คะ in a question (ไหมคะ, นะคะ).` });
        }
      }
    }
  }
  return problems;
}
