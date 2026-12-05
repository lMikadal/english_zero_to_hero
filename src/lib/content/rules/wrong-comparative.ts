// Rule "wrong-comparative" (ERROR): which adjectives take -er and which take more is read from the vocab bank (each adjective lists its comparative), not guessed:
//  - an adjective with a short comparative (bigger, easier, better) never takes "more": "more big", "more bigger", "more better", "more good";
//  - an adjective with "more ..." (expensive, beautiful, difficult) never takes -er: "expensiver", "beautifuller";
//  - the invented forms of irregular adjectives: gooder, badder, worser, "more bad";
//  - than is not "that" / "then": "bigger that the dog", "more expensive then the bag" (inside one sentence).
// Read in every learner-facing English and every accepted answer.
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { checkedEnglish } from "./grammar-not-yet";
import { tokenize } from "./lexicon";

export const WRONG_COMPARATIVE_RULE = "wrong-comparative";
/** Compound nouns that start with an adjective: "more free time", "more soft drinks" is more of the noun, not a comparative of free (week 47). */
const COMPOUND_NOUNS = new Set(["free time", "soft drink", "soft drinks"]);
const ALWAYS_WRONG = ["gooder", "badder", "worser", "more bad", "more worse", "more good", "more better", "more worser"];
/**
 * Adjectives that take both forms (quieter / more quiet, friendlier / more friendly): "more X" is correct for them, so it is not an error and the
 * course may accept it. One place: later bank words that take both join this list. "more" + the -er form is still wrong.
 */
export const TWO_FORM_ADJECTIVES: readonly string[] = ["quiet", "friendly", "clever", "simple", "narrow", "polite", "gentle", "common"];
const THAN_TYPOS = new Set(["that", "then"]);

type Tables = { wrong: Map<string, string>; comparatives: Set<string>; moreAdjectives: Set<string> };

function tables(ctx: RuleContext): Tables {
  const wrong = new Map<string, string>(ALWAYS_WRONG.map((w) => [w, `${w} is not English: say "better" / "worse" (good, bad)`]));
  const comparatives = new Set<string>(), moreAdjectives = new Set<string>();
  for (const { item } of ctx.bank.values()) {
    if (item.pos !== "adjective" || !item.forms?.comparative) continue;
    const adj = item.word.toLowerCase(), comp = item.forms.comparative.toLowerCase();
    if (comp.startsWith("more ")) {
      moreAdjectives.add(adj);
      for (const f of [`${adj}er`, `${adj}r`, `${adj}${adj.slice(-1)}er`, /[^aeiou]y$/.test(adj) ? `${adj.slice(0, -1)}ier` : `${adj}ier`]) wrong.set(f, `"${adj}" is a long adjective: say "${comp}", not "${f}"`);
    } else {
      comparatives.add(comp);
      if (!TWO_FORM_ADJECTIVES.includes(adj)) wrong.set(`more ${adj}`, `"${adj}" takes -er: say "${comp}", not "more ${adj}"`);
      wrong.set(`more ${comp}`, `"more" and "${comp}" together say it twice: say "${comp}"`);
      if (![`${adj}er`, `${adj}r`].includes(comp) && !/ier$|(.)\1er$/.test(comp)) wrong.set(`${adj}er`, `the comparative of "${adj}" is "${comp}", not "${adj}er"`);
    }
  }
  return { wrong, comparatives, moreAdjectives };
}

export function checkWrongComparative(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const { wrong, comparatives, moreAdjectives } = tables(ctx);
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          for (const sentence of f.text.split(/(?<=[.!?])\s+/)) {
            const t = tokenize(sentence);
            const problem = (message: string) => problems.push({ rule: WRONG_COMPARATIVE_RULE, file, id: ex.id, message: `${f.field} "${sentence.trim()}": ${message}.` });
            let hit = false;
            for (let i = 0; i < t.length && !hit; i++) {
              if (wrong.has(t[i])) { problem(wrong.get(t[i])!); hit = true; }
              else if (i + 1 < t.length && wrong.has(`${t[i]} ${t[i + 1]}`) && !COMPOUND_NOUNS.has(`${t[i + 1]} ${t[i + 2] ?? ""}`)) { problem(wrong.get(`${t[i]} ${t[i + 1]}`)!); hit = true; }
              else {
                const comparativeEnds = comparatives.has(t[i]) ? i : t[i] === "more" && moreAdjectives.has(t[i + 1] ?? "") ? i + 1 : -1;
                if (comparativeEnds >= 0 && THAN_TYPOS.has(t[comparativeEnds + 1] ?? "")) { problem(`after a comparative the word is "than", not "${t[comparativeEnds + 1]}"`); hit = true; }
              }
            }
          }
        }
      }
    }
  }
  return problems;
}
