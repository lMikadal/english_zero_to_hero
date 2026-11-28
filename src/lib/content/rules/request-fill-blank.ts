// Rule "request-fill-blank" (WARNING): in a polite request ("___ I have a dessert, please?") both Can and Could are right, but a blank takes one answer. The hint in the
// Thai instruction must decide, with the cue "สุภาพที่สุด" (most polite = Could) or the word "Could". Narrow on purpose: only a fill_blank whose answer is can / could and
// whose text is a request (it has "please" or starts with "___ I / we").
import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const REQUEST_FILL_BLANK_RULE = "request-fill-blank";

export function checkRequestFillBlank(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "fill_blank" || !ex.answer.some((a) => /^(can|could)$/i.test(a.trim()))) continue;
        const request = /\bplease\b/i.test(ex.text) || /^\s*___\s+(i|we)\b/i.test(ex.text);
        if (!request || /สุภาพที่สุด|Could/.test(ex.instruction.th)) continue;
        problems.push({ rule: REQUEST_FILL_BLANK_RULE, file, id: ex.id, severity: "warning", message: `"${ex.text}": Can and Could are both right in a request but the blank takes one. Put the cue "สุภาพที่สุด" or the word "Could" in the Thai hint (for example "ขอแบบสุภาพที่สุด" = Could) or make the sentence decide.` });
      }
    }
  }
  return problems;
}
