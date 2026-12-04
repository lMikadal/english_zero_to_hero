// Rule "blank-choices" (WARNING): a fill_blank takes ONE answer per blank, so a Thai hint that maps to several English words in this course
// (HINT_MAPPINGS: ห้าม = mustn't / can't / don't, ต้อง = must / have to, จะ = will / going to, เริ่ม = start / begin, กลับมาถึง = get back / come back) must name the English choices in the instruction
// ("เติมคำด้วย must หรือ mustn't (ต้อง; ห้าม)"), unless the text leaves one answer ("She ___ to iron": have / has to). The polite-request pair
// (ขอ ... สุภาพ = can / could) has its own rule, request-fill-blank. A hint is only read when a blank's answer is one of the mapping's answers.
import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const BLANK_CHOICES_RULE = "blank-choices";
export type HintMapping = { thai: string; answers: RegExp; english: RegExp; beforeTo: boolean; choices: string };
export const HINT_MAPPINGS: readonly HintMapping[] = [
  { thai: "ห้าม", answers: /^(?:mustn't|must not|can't|cannot|can not|don't|do not)$/i, english: /\b(?:mustn't|must|can't|cannot|can|don't|do not)\b/i, beforeTo: false, choices: "mustn't / can't / don't" },
  { thai: "ต้อง", answers: /^(?:must|have|has|have to|has to)$/i, english: /\b(?:must|have to|has to|have|has)\b/i, beforeTo: true, choices: "must / have to" },
  { thai: "จะ", answers: /^(?:will|going|going to|won't)$/i, english: /\b(?:will|going to|going|won't)\b/i, beforeTo: true, choices: "will / going to" },
  { thai: "เริ่ม", answers: /^(?:start|starts|started|starting|begin|begins|began|begun|beginning)$/i, english: /\b(?:start|started|begin|began)\b/i, beforeTo: false, choices: "start / begin" },
  { thai: "กลับมาถึง", answers: /^(?:get|gets|got|getting|come|comes|came|coming)$/i, english: /\b(?:get|got|come|came)\b/i, beforeTo: false, choices: "get back / come back" },
];

export function checkBlankChoices(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "fill_blank") continue;
        const parts = ex.text.split("___");
        for (const m of HINT_MAPPINGS) {
          if (!ex.instruction.th.includes(m.thai) || m.english.test(ex.instruction.th)) continue;
          const open = ex.answer.some((a, i) => m.answers.test(a.trim()) && !(m.beforeTo && /^\s+to\b/i.test(parts[i + 1] ?? "")));
          if (!open) continue;
          problems.push({ rule: BLANK_CHOICES_RULE, file, id: ex.id, severity: "warning", message: `"${ex.text}": the hint "${m.thai}" fits several English answers (${m.choices}) but a blank takes one. Name the English words in the instruction, for example "เติมคำด้วย must หรือ mustn't (ต้อง; ห้าม)".` });
          break;
        }
      }
    }
  }
  return problems;
}
