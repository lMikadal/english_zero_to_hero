// Rule "to-infinitive" (ERROR): after "going to" and after want / need / like (wants, needed, liked ...) + "to" the verb is the base form, and
// "going to" needs a form of be before it. Wrong: "going to went", "going to goes", "wants to goes", "want to going", "going to to", "like to played";
// "I going to swim", "He going to visit" (the Thai speaker leaves out be). Looks at the word after "to" (a past, -s or -ing form or a second "to"),
// in every learner-facing English and every accepted answer. "going to the market" (a place) is not a verb and is left alone.
import type { Problem } from "../loader";
import { PROPER_NAMES } from "./allowlists";
import type { RuleContext } from "./context";
import { checkedEnglish, grammarGates } from "./grammar-not-yet";
import { tokenize } from "./lexicon";

export const TO_INFINITIVE_RULE = "to-infinitive";
const WANT = new Set(["want", "wants", "wanted", "need", "needs", "needed", "like", "likes", "liked", "hope", "hopes", "hoped", "hate", "hates", "hated", "love", "loves", "loved"]);
const BAD_STRUCTURES = new Set(["third-person-s", "es-ending", "past-regular", "past-irregular"]);
const SUBJECTS = new Set(["i", "you", "he", "she", "it", "we", "they", ...PROPER_NAMES.map((n) => n.toLowerCase())]);

export function checkToInfinitive(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const gate = grammarGates(ctx);
  const badForm = (w: string) => {
    const g = gate.get(w);
    return !!g && (BAD_STRUCTURES.has(g.structure) || (g.structure === "present-continuous" && w.endsWith("ing")));
  };
  const verbs = gate.get("going to + verb")?.verbs ?? new Set<string>();
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          for (const sentence of f.text.split(/(?<=[.!?])\s+/)) {
            const t = tokenize(sentence);
            const contractedBe = /['’]s\s+going\s+to\b/i.test(sentence) || sentence.includes("___"); // "Leo's going to" is "Leo is"; a blank is the be itself
            let message: string | undefined;
            t.forEach((w, i) => {
              if (message) return;
              const goingTo = w === "going" && t[i + 1] === "to";
              const wantTo = WANT.has(w) && t[i + 1] === "to";
              if (!goingTo && !wantTo) return;
              const next = t[i + 2] ?? "";
              if (next === "to" || badForm(next)) message = `after "${w} to" the verb stays in the base form ("${next}" is not: I am going to swim, I want to swim)`;
              else if (!contractedBe && goingTo && verbs.has(next) && SUBJECTS.has(t[i - 1] ?? "") && !["am", "is", "are"].includes(t[i - 2] ?? "") && !["am", "is", "are"].includes(t[i - 1] ?? "")) message = `"going to" needs am / is / are before it ("I am going to ${next}", not "${t[i - 1]} going to ${next}")`;
            });
            if (message) problems.push({ rule: TO_INFINITIVE_RULE, file, id: ex.id, message: `${f.field} "${sentence.trim()}": ${message}.` });
          }
        }
      }
    }
  }
  return problems;
}
