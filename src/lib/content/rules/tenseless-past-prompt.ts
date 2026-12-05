// Rule "tenseless-past-prompt" (WARNING): Thai verbs have no tense. A translate_th_en whose model answer (accept[0]) is in the
// Past Simple but whose Thai prompt carries no past marker is ambiguous: a learner who writes the correct Present Simple
// translation is marked wrong ("เราสนุกกับหนังเรื่องนี้" = We enjoyed / We enjoy the film). Put a past time word in the Thai
// (and the matching word in the accepts), do not accept the present: the day exists to practise the past form.
// The model answer is past when it uses a gated past form (was / were / did / the -ed form of a bank verb / the irregular list).
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { grammarGates, hasUnrealWishLead, usedForms } from "./grammar-not-yet";

export const TENSELESS_PAST_PROMPT_RULE = "tenseless-past-prompt";

/**
 * Thai past markers: เมื่อวาน (also เมื่อวานนี้), เมื่อคืน, เมื่อก่อน, ที่แล้ว (ปีที่แล้ว, สัปดาห์ที่แล้ว, ครั้งที่แล้ว), X-ก่อน
 * counted back in time (วันก่อน, สัปดาห์ก่อน, เดือนก่อน, ปีก่อน, ชั่วโมงก่อน) . A bare "ก่อน" and a
 * bare "เมื่อ" are NOT markers (ก่อน = before, เมื่อไร = when).
 */
export const PAST_MARKERS: readonly string[] = ["เมื่อวาน", "เมื่อคืน", "เมื่อก่อน", "ที่แล้ว", "วันก่อน", "สัปดาห์ก่อน", "เดือนก่อน", "ปีก่อน", "ชั่วโมงก่อน", "คืนก่อน", "ตอนเด็ก", "ขวบ"]; // ตอนเด็ก / ตอนหกขวบ: a time of life that is over (week 31, could)
const PAST_STRUCTURES = new Set(["past-be", "past-regular", "past-did", "past-irregular"]);

export function checkTenselessPastPrompt(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const gate = grammarGates(ctx);
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en") continue;
        // present perfect (have / has + participle): the Thai เคย / ไม่เคย / แล้ว carries the tense, a past marker would be wrong
        if (/\b(?:have|has)\b(?!\s+to\b)/i.test(ex.accept[0]) || /'ve\b/i.test(ex.accept[0])) continue;
        // past perfect (had / 'd + participle): พอ ... ก็ ... ไปแล้ว / แล้ว in the Thai carries the order and the past (week 40)
        if (/\b(?:had|i'd|you'd|he'd|she'd|we'd|they'd)\s+(?:(?:already|never|just|not)\s+)?[a-z]+(?:ed|en|ne|wn|ft|st|nt|lt|ht|ck|ng|un|ut|ad|ld)\b/i.test(ex.accept[0]) && ex.th.includes("แล้ว")) continue;
        // past continuous (was / were + -ing): กำลัง ... ตอนที่ / ขณะที่ in the Thai carries the tense
        if (/\b(?:was|were)\s+(?:not\s+|never\s+)?[a-z]{3,}ing\b/i.test(ex.accept[0])) continue;
        // second conditional (if + past, would): the past form is unreal, not past time; the Thai carries สมมติว่า / ถ้าฉันเป็นคุณ instead
        if (/\bif\b/i.test(ex.accept[0]) && /\bwould(?:n't)?\b|'d\b/i.test(ex.accept[0])) continue;
        // wish / If only + past (week 47): the past form is unreal (I wish I had more time = now), the Thai carries ถ้า ... ก็ดี / อยากให้ / เสียดาย instead
        if (hasUnrealWishLead(ex.accept[0])) continue;
        // present passive (is / are + participle): the participle after am / is / are is never a past form ("This table is made of wood")
        // a present passive question (Is this ring made of silver? Are the leaves picked by hand?): is / are + one to three words + participle
        const asked = ex.accept[0].replace(/^(\s*(?:(?:what|where|when|how|why|who)\s+)?(?:is|are|isn't|aren't))((?:\s+[a-z']+){1,3}?)\s+[a-z]+(?:ed|en|ht|lt|ld|ne|de|wn)\b/i, "$1$2");
        const answer = asked.replace(/\b(am|is|are|isn't|aren't)\s+(?:not\s+)?(?:(?:always|usually|often|sometimes|never|also|still)\s+)?[a-z]+(?:ed|en)?\b/gi, "$1");
        const past = usedForms(answer, gate).filter((f) => PAST_STRUCTURES.has(gate.get(f)!.structure));
        if (past.length === 0 || PAST_MARKERS.some((m) => ex.th.includes(m))) continue;
        problems.push({
          rule: TENSELESS_PAST_PROMPT_RULE, file, id: ex.id, severity: "warning",
          message: `the model answer "${ex.accept[0]}" is in the past ("${past[0]}") but the Thai prompt "${ex.th}" has no past marker (เมื่อวาน, ปีที่แล้ว, สัปดาห์ที่แล้ว, เมื่อ...ก่อน), so a correct Present Simple translation would be marked wrong. Add a past time word to the Thai and the matching word to the accepted answers.`,
        });
      }
    }
  }
  return problems;
}
