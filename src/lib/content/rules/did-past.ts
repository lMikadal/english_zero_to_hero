// Rule "did-past" (ERROR): after did / didn't the verb stays in the base form: "Did you go?", "I didn't visit", never "Did you went?",
// "I didn't visited" (the classic mistake; the day-79 card shows it as ✗ in Thai text, which this rule does not read). Looks at the
// next three words after "did" inside one sentence, in every learner-facing English and every accepted answer.
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { checkedEnglish, grammarGates } from "./grammar-not-yet";
import { tokenize } from "./lexicon";

export const DID_PAST_RULE = "did-past";
const PAST_STRUCTURES = new Set(["past-regular", "past-irregular"]);

export function checkDidPast(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const gate = grammarGates(ctx);
  const isPast = (w: string) => { const g = gate.get(w); return !!g && PAST_STRUCTURES.has(g.structure); };
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          for (const sentence of f.text.split(/(?<=[.!?])\s+/)) {
            const t = tokenize(sentence);
            const at = t.findIndex((w, i) => w === "did" && t.slice(i + 1, i + 4).some(isPast));
            if (at < 0) continue;
            const bad = t.slice(at + 1, at + 4).find(isPast)!;
            problems.push({ rule: DID_PAST_RULE, file, id: ex.id, message: `${f.field} "${sentence.trim()}": after did / didn't the verb stays in the base form ("${bad}" should be the base form: Did you go? I didn't visit).` });
            break;
          }
        }
      }
    }
  }
  return problems;
}
