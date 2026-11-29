// Rule "place-prepositions" (ERROR): the classic Thai-learner mistakes with place prepositions (week 21):
//   "in front the bank" / "in front from the bank"  -> in front OF;     "next the bank" / "next a shop" -> next TO;
//   "is opposite of the bank"                       -> opposite + noun, no of ("the opposite of big" is a noun and passes);
//   "near of", "behind of", "between of", "over of", "across of", "along of", "through of", "near from" -> no of / from.
// Correct and untouched: "across the street from the bank", "across from the bank", "far from", "east of", "next door", "next week", "the next bank".
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { checkedEnglish } from "./grammar-not-yet";
import { tokenize } from "./lexicon";

export const PLACE_PREPOSITIONS_RULE = "place-prepositions";
const DET = new Set(["the", "a", "an", "my", "your", "his", "her", "our", "their", "this", "that", "these", "those", "it", "me", "him", "us", "them"]);
const BE = new Set(["is", "are", "was", "were", "be", "am"]);
const NO_OF = new Set(["near", "behind", "between", "over", "across", "along", "through", "under", "opposite"]);

export function checkPlacePrepositions(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          for (const sentence of f.text.split(/(?<=[.!?])\s+|\n+/)) {
            if (sentence.includes("___")) continue; // a blank hides the word
            const t = tokenize(sentence);
            let why: string | undefined;
            t.forEach((w, i) => {
              if (why) return;
              const next = t[i + 1];
              if (w === "front" && t[i - 1] === "in" && next !== undefined && next !== "of") why = `"in front" needs "of": "in front of the bank"`;
              else if (w === "next" && next !== undefined && DET.has(next)) why = `"next" needs "to" before a place: "next to the bank"`;
              else if (NO_OF.has(w) && (next === "of" || (w === "near" && next === "from")) && !(w === "opposite" && !BE.has(t[i - 1] ?? ""))) why = `"${w}" is followed by the place directly: "${w} the bank", not "${w} ${next} the bank"`;
            });
            if (why) problems.push({ rule: PLACE_PREPOSITIONS_RULE, file, id: ex.id, message: `${f.field} "${sentence.trim()}": ${why}.` });
          }
        }
      }
    }
  }
  return problems;
}
