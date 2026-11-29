// Rule "extra-accept-words" (WARNING): taught-words reads only the model answer (accept[0]) of a translate_th_en, so an untaught WORD in an
// extra accepted answer was never noticed. Extra accepts stay exempt from the grammar gates by design (a learner who knows more may type
// them) but an untaught word deserves a look. Allowlist: EXTRA_ACCEPT_ALLOWED in allowlists.ts.
import type { Problem } from "../loader";
import { EXTRA_ACCEPT_ALLOWED } from "./allowlists";
import type { RuleContext } from "./context";
import { firstDayOfForms, unknown } from "./taught-words";

export const EXTRA_ACCEPT_WORDS_RULE = "extra-accept-words";

export function checkExtraAcceptWords(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const firstDay = firstDayOfForms(ctx);
  for (const { file, day, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        const extras: string[] = ex.type === "translate_th_en" ? ex.accept.slice(1) : ex.type === "arrange_words" || ex.type === "dictation" ? (ex.accept ?? []) : [];
        extras.forEach((text, i) => {
          const bad = unknown(text, day, firstDay).filter((w) => !(`${ex.id}:${w}` in EXTRA_ACCEPT_ALLOWED));
          if (bad.length) {
            problems.push({
              rule: EXTRA_ACCEPT_WORDS_RULE, file, id: ex.id, severity: "warning",
              message: `extra accept "${text}" (accept #${i + (ex.type === "translate_th_en" ? 2 : 1)}) uses words not taught by day ${day}: ${bad.map((w) => `"${w}"`).join(", ")}. A learner who knows more may type it, but check it is intended; or add "<exercise id>:<word>" with a reason to EXTRA_ACCEPT_ALLOWED in allowlists.ts.`,
            });
          }
        });
      }
    }
  }
  return problems;
}
