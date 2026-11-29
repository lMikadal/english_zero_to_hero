// Rule "bed-gloss" (WARNING): in Thai hotels เตียงคู่ is a TWIN room (two beds) and เตียงใหญ่ a DOUBLE room (one big bed). A double room paired with เตียงคู่, or a twin room with เตียงใหญ่,
// is a wrong gloss (week 21 review: d143-write-04). Read: the vocab examples, grammar_note examples and translate_th_en prompts with their first accepted answer.
import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const BED_GLOSS_RULE = "bed-gloss";
const wrong = (en: string, th: string): string | undefined => {
  if (/\bdouble\b/i.test(en) && th.includes("เตียงคู่")) return `"double" is เตียงใหญ่ (one big bed); เตียงคู่ is a twin room`;
  if (/\btwin\b/i.test(en) && th.includes("เตียงใหญ่")) return `"twin" is เตียงคู่ (two beds); เตียงใหญ่ is a double room`;
  return undefined;
};

export function checkBedGloss(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { item, file } of ctx.bank.values()) item.examples.forEach((ex, i) => { const w = wrong(ex.en, ex.th); if (w) problems.push({ rule: BED_GLOSS_RULE, file, id: item.id, severity: "warning", message: `examples[${i}] "${ex.en}" / "${ex.th}": ${w}.` }); });
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        const pairs: [string, string][] = ex.type === "translate_th_en" ? [[ex.accept[0], ex.th]] : ex.type === "grammar_note" ? ex.examples.map((e) => [e.en, e.th] as [string, string]) : [];
        for (const [en, th] of pairs) { const w = wrong(en, th); if (w) problems.push({ rule: BED_GLOSS_RULE, file, id: ex.id, severity: "warning", message: `"${en}" / "${th}": ${w}.` }); }
      }
    }
  }
  return problems;
}
