// Rule "strict-spelling" (WARNING): `strict: true` turns off the folding of spellings (kilometre / kilometer, colour / color), so a learner on the default US voice who types
// the US spelling is marked wrong (week 20 review: d136-listen-04, d139-listen-05). A strict item whose model text has a word of the UK/US table must list the other spelling in an
// accepted answer, or drop `strict`.
import { isSenseDependent, otherSpelling } from "@/lib/answers/spelling";
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { tokenize } from "./lexicon";

export const STRICT_SPELLING_RULE = "strict-spelling";

export function checkStrictSpelling(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (!("strict" in ex) || ex.strict !== true) continue;
        let model: string[] = [], others: string[] = [];
        if (ex.type === "dictation") { model = [ex.audioText]; others = ex.accept ?? []; }
        else if (ex.type === "translate_th_en") { model = [ex.accept[0]]; others = ex.accept.slice(1); }
        else if (ex.type === "arrange_words") { model = [ex.answer]; others = ex.accept ?? []; }
        else if (ex.type === "fill_blank") { model = [ex.text, ...ex.answer]; }
        else continue;
        const have = new Set(others.flatMap((a) => tokenize(a)));
        const missing = [...new Set(model.flatMap((m) => tokenize(m)))].filter((w) => { const o = otherSpelling(w); return o !== undefined && !isSenseDependent(w) && !have.has(o); });
        if (missing.length > 0) problems.push({ rule: STRICT_SPELLING_RULE, file, id: ex.id, severity: "warning", message: `strict item with ${missing.map((w) => `"${w}" (also "${otherSpelling(w)}")`).join(", ")}: strict turns off the UK/US folding, so the other spelling is marked wrong. Accept it in \`accept\`, or remove "strict": true.` });
      }
    }
  }
  return problems;
}
