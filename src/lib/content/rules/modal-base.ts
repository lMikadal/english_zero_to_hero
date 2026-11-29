// Rule "modal-base" (ERROR): after can / can't / cannot / could / will / won't / 'll the verb is the base form: "I can swim", "She can't cook", "Can he go?".
// Never "can to swim", "she can swims", "can swimming", "can't went", "can cooked". Looks at the word right after the modal (after "not", and after
// the subject of a question "Can she ...", "What can he ...") in every learner-facing English and every accepted answer.
import type { Problem } from "../loader";
import { PROPER_NAMES } from "./allowlists";
import type { RuleContext } from "./context";
import { checkedEnglish, grammarGates } from "./grammar-not-yet";
import { tokenize } from "./lexicon";

export const MODAL_BASE_RULE = "modal-base";
const MODALS = new Set(["can", "could", "will"]);
const SUBJECTS = new Set(["i", "you", "he", "she", "it", "we", "they", ...PROPER_NAMES.map((n) => n.toLowerCase())]);
const WH = new Set(["what", "where", "when", "why", "how", "who"]);
const ADVERBS = new Set(["also", "really", "never", "always", "often", "just", "only", "still", "now", "too", "even", "usually", "sometimes"]);
const BAD_STRUCTURES = new Set(["third-person-s", "es-ending", "past-regular", "past-irregular"]);

/** The wrong word after a modal in one sentence's tokens, or undefined. */
export function wrongAfterModal(tokens: string[], badForm: (w: string) => boolean): string | undefined {
  for (let i = 0; i < tokens.length; i++) {
    if (!MODALS.has(tokens[i])) continue;
    let k = i + 1;
    if (tokens[k] === "not") k++;
    if (SUBJECTS.has(tokens[k] ?? "") && (i === 0 || WH.has(tokens[i - 1]))) k++;
    if (ADVERBS.has(tokens[k] ?? "")) k++;
    const w = tokens[k];
    if (w === undefined) continue;
    if (MODALS.has(w)) return w; // two modals in a row: "won't can", "will can"
    if (w === "to" || (w.length > 4 && w.endsWith("ing") && badForm(w)) || badForm(w)) return w;
  }
  return undefined;
}

export function checkModalBase(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const gate = grammarGates(ctx);
  const badForm = (w: string) => {
    const g = gate.get(w);
    return !!g && (BAD_STRUCTURES.has(g.structure) || (g.structure === "present-continuous" && w.endsWith("ing")));
  };
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          for (const sentence of f.text.split(/(?<=[.!?])\s+/)) {
            const bad = wrongAfterModal(tokenize(sentence), badForm);
            if (bad) problems.push({ rule: MODAL_BASE_RULE, file, id: ex.id, message: `${f.field} "${sentence.trim()}": after can / can't / could the verb stays in the base form ("${bad}" is not: I can swim, She can't cook, Can he go?).` });
          }
        }
      }
    }
  }
  return problems;
}
