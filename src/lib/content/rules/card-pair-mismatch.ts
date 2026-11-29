// Rule "card-pair-mismatch" (ERROR): in a grammar card the mistake is shown as "wrong ✗ → right ✓" and the ✓ must be the corrected form of the SAME sentence.
// A pair whose two sides (both at least three words) share fewer than half of their words corrects a different sentence ("Can I to sit here? ✗ → Can I open
// the window? ✓"): the learner cannot see what changed. Read in the bodyTh of every grammar_note.
import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const CARD_PAIR_MISMATCH_RULE = "card-pair-mismatch";
const PAIR = /([A-Za-z][A-Za-z'’,.?! \-]*?)\s*✗\s*→\s*([A-Za-z][A-Za-z'’,.?! \-]*?)\s*✓/g;
const NEGATION = /\b(?:never|not|no|nobody|nothing)\b|n't\b/i;
const words = (s: string): string[] => s.toLowerCase().match(/[a-z']+/g) ?? [];

export function checkCardPairMismatch(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, lesson } of ctx.lessons) {
    for (const section of lesson.sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "grammar_note") continue;
        for (const m of ex.bodyTh.matchAll(PAIR)) {
          const a = words(m[1]), b = words(m[2]);
          if (NEGATION.test(m[1]) !== NEGATION.test(m[2])) {
            problems.push({ rule: CARD_PAIR_MISMATCH_RULE, file, id: ex.id, message: `bodyTh pair "${m[1].trim()} ✗ → ${m[2].trim()} ✓": one side has a negation (never / not / n't / no) and the other has none. The ✓ must keep the meaning of the ✗ sentence; only the mistake changes.` });
            continue;
          }
          if (a.length < 3 || b.length < 3) continue;
          const common = a.filter((w) => b.includes(w)).length;
          if (common / Math.min(a.length, b.length) >= 0.5) continue;
          problems.push({ rule: CARD_PAIR_MISMATCH_RULE, file, id: ex.id, message: `bodyTh pair "${m[1].trim()} ✗ → ${m[2].trim()} ✓": the two sides share only ${common} word(s). The ✓ must be the corrected form of the same sentence ("Can I to sit here? ✗ → Can I sit here? ✓").` });
        }
      }
    }
  }
  return problems;
}
