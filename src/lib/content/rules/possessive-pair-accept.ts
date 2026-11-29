// Rule "possessive-pair-accept" (WARNING): a translate item whose model answer is "The / This X is mine / yours / ours / theirs / hers" and whose Thai prompt has นี้ (this)
// is also said "This is my / your / our / their / her X". The pair must be accepted (week 20 review: d135-write-04, d139-write-04). Narrow: only นี้ prompts.
import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const POSSESSIVE_PAIR_ACCEPT_RULE = "possessive-pair-accept";
const PAIR: Record<string, string> = { mine: "my", yours: "your", ours: "our", theirs: "their", hers: "her" };
const MODEL = /^(?:the|this|that)\s+(?:[a-z]+\s+)*([a-z]+)\s+is\s+(mine|yours|ours|theirs|hers)\.?$/i;

export function checkPossessivePairAccept(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en" || !ex.th.includes("นี้")) continue;
        const m = MODEL.exec(ex.accept[0].trim());
        if (!m) continue;
        const noun = m[1].toLowerCase(), possessive = PAIR[m[2].toLowerCase()];
        const pair = new RegExp(String.raw`^(?:this|that|it)(?:'s| is)\s+${possessive}\s+(?:[a-z]+\s+)*${noun}\.?$`, "i");
        if (ex.accept.some((a) => pair.test(a.trim()))) continue;
        problems.push({ rule: POSSESSIVE_PAIR_ACCEPT_RULE, file, id: ex.id, severity: "warning", message: `"${ex.th}": "${ex.accept[0]}" is also said "This is ${possessive} ${noun}", but that is not accepted. Add it to accept.` });
      }
    }
  }
  return problems;
}
