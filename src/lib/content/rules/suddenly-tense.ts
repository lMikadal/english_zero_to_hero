// Rule "suddenly-tense" (WARNING): "suddenly" tells what happened at one moment, so its clause is in the past: "Suddenly it started to rain", not "Suddenly it is quiet" / "Suddenly the bus comes".
// Read: suddenly at the start of a sentence (or right after a subject) followed by a subject and a present simple verb (am / is / are / has / have, a third-person -s form of a bank verb, or a bare bank verb
// after I / you / we / they). Not read: the past, going to / will / had to, and "suddenly" after the verb ("stopped suddenly").
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { checkedEnglish } from "./grammar-not-yet";
import { tokenize } from "./lexicon";

export const SUDDENLY_TENSE_RULE = "suddenly-tense";
const PRESENT_BE = new Set(["is", "are", "am", "has", "have"]);
const PRONOUNS = new Set(["i", "you", "we", "they", "he", "she", "it"]);

export function checkSuddenlyTense(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const bases = new Set<string>(), thirds = new Set<string>();
  for (const { item } of ctx.bank.values()) {
    if (item.pos !== "verb") continue;
    const w = item.word.toLowerCase().split(/\s+/)[0];
    bases.add(w);
    for (const f of [`${w}s`, `${w}es`, /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : ""]) if (f) thirds.add(f);
  }
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          for (const sentence of f.text.split(/(?<=[.!?])\s+/)) {
            const t = tokenize(sentence);
            const at = t.indexOf("suddenly");
            if (at < 0 || at > 2 || t.some((w) => ["will", "would", "going", "had", "was", "were", "did", "can", "could", "must", "should"].includes(w))) continue; // past, future and helpers: not read
            // the clause after "suddenly": skip up to 3 subject words, then the first verb-like word
            let bad = false;
            for (let k = at + 1; k < Math.min(t.length, at + 5); k++) {
              const w = t[k];
              if (["will", "would", "can", "could", "must", "should", "going", "had", "was", "were", "did"].includes(w)) break;
              if (PRESENT_BE.has(w) || thirds.has(w) || (bases.has(w) && PRONOUNS.has(t[k - 1] ?? "") && t[k - 1] !== "it" && t[k - 1] !== "he" && t[k - 1] !== "she")) { bad = true; break; }
            }
            if (bad || (at > 0 && (PRESENT_BE.has(t[at + 1] ?? "") || thirds.has(t[at + 1] ?? "")))) problems.push({ rule: SUDDENLY_TENSE_RULE, file, id: ex.id, severity: "warning", message: `${f.field} "${sentence.trim()}": "suddenly" is for something that happened: use the past ("Suddenly it started to rain", "Suddenly the bus came"), not the present.` });
          }
        }
      }
    }
  }
  return problems;
}
