// Rule "prohibition-accepts" (WARNING): a translate_th_en whose Thai starts with ห้าม ("ห้ามวิ่ง") is a sign or a rule, and the most natural English is the
// imperative "Don't run" / "Do not run" (the same sign says "You mustn't run"). From day 114 (must / mustn't) such an item must accept at least one
// "Don't ..." / "Do not ..." answer, or a learner who writes the sign form is marked wrong. (Week 17 review.)
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { tokenize } from "./lexicon";

export const PROHIBITION_ACCEPTS_RULE = "prohibition-accepts";
const FROM_DAY = 114;

export function checkProhibitionAccepts(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, day, sections } of ctx.units) {
    if (day < FROM_DAY) continue;
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en" || !ex.th.trim().startsWith("ห้าม")) continue;
        const imperative = ex.accept.some((a) => {
          const t = tokenize(a);
          return t[0] === "do" && t[1] === "not";
        });
        if (imperative) continue;
        problems.push({ rule: PROHIBITION_ACCEPTS_RULE, file, id: ex.id, severity: "warning", message: `"${ex.th}": a ห้าม sign or rule is most naturally "Don't ..." / "Do not ...", but no accepted answer starts that way (accept: ${JSON.stringify(ex.accept)}). Add the imperative, for example "Don't run" and "Do not run".` });
      }
    }
  }
  return problems;
}
