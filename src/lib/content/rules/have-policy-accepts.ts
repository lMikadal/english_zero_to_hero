// Rule "have-policy-accepts" (WARNING): the course accepts "The room has a table" / "Does the kitchen have a fridge" as extra answers for a มี translation
// ("there is / there are" is the taught form, "have" is natural English too). Applied unevenly it marks a learner wrong for the parallel negative or question:
// within a week (7 days), once ANY มี translation (an item whose answers are there is / there are forms) accepts a have / has answer, every negative
// (ไม่มี) and every question (ไหม, กี่) มี translation of that week must accept one too ("We don't have any butter", "Do we have any oil").
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { tokenize } from "./lexicon";

export const HAVE_POLICY_ACCEPTS_RULE = "have-policy-accepts";
const weekOf = (day: number) => Math.ceil(day / 7);

export function checkHavePolicyAccepts(ctx: RuleContext): Problem[] {
  type Item = { file: string; id: string; th: string; hasHave: boolean; week: number };
  const items: Item[] = [];
  for (const { file, day, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en" || !ex.th.includes("มี")) continue;
        const tokens = ex.accept.map((a) => tokenize(a));
        if (!tokens.some((t) => t.includes("there"))) continue; // only there is / there are items
        items.push({ file, id: ex.id, th: ex.th, hasHave: tokens.some((t) => t.includes("have") || t.includes("has")), week: weekOf(day) });
      }
    }
  }
  const weeks = new Set(items.filter((i) => i.hasHave).map((i) => i.week));
  return items
    .filter((i) => weeks.has(i.week) && !i.hasHave && (/ไม่มี|ไม่ได้มี/.test(i.th) || /ไหม|กี่|หรือเปล่า/.test(i.th)))
    .map((i) => ({ rule: HAVE_POLICY_ACCEPTS_RULE, file: i.file, id: i.id, severity: "warning" as const, message: `"${i.th}": another มี translation of week ${i.week} accepts a have / has answer, but this ${/ไม่มี|ไม่ได้มี/.test(i.th) ? "negative" : "question"} does not. Add the parallel form ("We don't have any butter", "Do we have any oil", "Does the kitchen have a fridge").` }));
}
