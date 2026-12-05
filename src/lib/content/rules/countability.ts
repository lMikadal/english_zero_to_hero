// Rules built on the `countability` marker of the vocab bank (nouns: "countable" | "uncountable" | "both"; an unmarked noun is never judged uncountable).
//  many-uncountable (ERROR)    "many money", "How many water"
//  much-plural (ERROR)         "much eggs", "How much chairs"
//  much-positive (WARNING)     "I have much money": a plain positive statement, a lot of is natural (too much / so much / questions / negatives are fine)
//  a-uncountable (ERROR)       "a rice", "an advice", "a big furniture" (not "a rice bowl", not "both" nouns such as "a coffee")
//  uncountable-plural (ERROR)  "advices", "homeworks", "luggages", "furnitures"
//  there-agreement (ERROR)     "There is two chairs", "There are a table", "There are some rice" ("There is a table and two chairs": the first noun phrase decides)
//  some-any-use (WARNING)      "some" in a negative, "any" in a plain positive: both can be right ("any day"), so only a warning
// Read in every learner-facing English text and accepted answer (not grammar cards).
import { ADJECTIVES } from "@/lib/answers/equivalents";
import { PROPER_NAMES } from "./allowlists";
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { checkedEnglish } from "./grammar-not-yet";
import { tokenize } from "./lexicon";

export const COUNTABILITY_RULES = ["many-uncountable", "much-plural", "much-positive", "a-uncountable", "uncountable-plural", "there-agreement", "some-any-use"] as const;
const NUMBERS = new Set(["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "twenty", "thirty", "hundred", "several", "few", "many", "both"]);
const NEGATION = new Set(["not", "never", "no", "without", "hardly"]);
/** After "a rice" a word that is not one of these is probably the second half of a compound ("a rice bowl"): not judged. */
const STOP = new Set(["is", "are", "was", "were", "am", "and", "or", "but", "in", "on", "at", "to", "of", "for", "with", "from", "by", "that", "who", "which", "when", "too", "please", "now", "today", "here", "there"]);
const NAMES = PROPER_NAMES.map((n) => n.toLowerCase());
const FREQUENCY = new Set(["always", "usually", "often", "sometimes", "never", "also", "just"]);
const IRREGULAR_PLURALS = ["people", "children", "men", "women", "feet", "teeth", "mice"];

type Sets = { uncountable: Set<string>; plural: Set<string>; singular: Set<string>; adjectives: Set<string>; verbs: Set<string> };
function sets(ctx: RuleContext): Sets {
  const uncountable = new Set<string>(), plural = new Set<string>(IRREGULAR_PLURALS), singular = new Set<string>(), adjectives = new Set<string>(ADJECTIVES), verbs = new Set<string>();
  for (const { item } of ctx.bank.values()) {
    const w = item.word.toLowerCase();
    if (item.pos === "adjective") adjectives.add(w);
    if (item.pos === "verb") verbs.add(w);
    if (item.pos !== "noun") continue;
    if (item.countability === "uncountable") { uncountable.add(w); continue; }
    singular.add(w);
    for (const pl of [item.forms?.plural, `${w}s`, `${w}es`, /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : undefined]) if (pl) plural.add(pl.toLowerCase());
  }
  for (const w of uncountable) plural.delete(w);
  return { uncountable, plural, singular, adjectives, verbs };
}

/** The head noun after optional adjectives starting at index i, with its index. */
function head(t: string[], i: number, s: Sets): { word: string; at: number } | undefined {
  let k = i;
  while (k < t.length && s.adjectives.has(t[k])) k++;
  const w = t[k];
  return w !== undefined && (s.uncountable.has(w) || s.plural.has(w) || s.singular.has(w)) ? { word: w, at: k } : undefined;
}

function thereAgreement(t: string[], s: Sets): string | undefined {
  for (let i = 0; i < t.length; i++) {
    let verb: string | undefined, k: number;
    if (t[i] === "there" && (t[i + 1] === "is" || t[i + 1] === "are")) { verb = t[i + 1]; k = i + 2; if (t[k] === "not") k++; }
    else if ((t[i] === "is" || t[i] === "are") && t[i + 1] === "there") { verb = t[i]; k = i + 2; }
    else continue;
    if (t[k] === "no") k++;
    const first = t[k];
    let group: "singular" | "plural" | undefined;
    if (first === "one" && (t[k + 1] === "hundred" || t[k + 1] === "thousand" || t[k + 1] === "million")) group = "plural";
    else if (first === "one" && t[k + 1] === "or") group = undefined;
    else if (first === "a" || first === "an" || first === "one") {
      if (t[k + 1] === "lot" || t[k + 1] === "few" || t[k + 1] === "couple" || t[k + 1] === "pair") { group = undefined; }
      else group = "singular";
    } else if (first !== undefined && NUMBERS.has(first)) group = "plural";
    if (first === "a" && t[k + 1] === "lot" && t[k + 2] === "of" || first === "lots" && t[k + 1] === "of") {
      const h = head(t, k + 3, s) ?? head(t, k + 2, s);
      if (h) group = s.plural.has(h.word) ? "plural" : s.uncountable.has(h.word) ? "singular" : undefined;
    } else if (first === "some" || first === "any" || group === undefined) {
      const h = head(t, first === "some" || first === "any" ? k + 1 : k, s);
      if (h) group = s.plural.has(h.word) ? "plural" : s.uncountable.has(h.word) ? "singular" : (first === "some" || first === "any" ? undefined : "singular");
      if (h && !s.plural.has(h.word) && !s.uncountable.has(h.word) && first !== "some" && first !== "any") group = undefined; // a bare singular noun: not judged
    }
    if (group === "plural" && verb === "is") return `"there is" goes with one thing or an uncountable noun: "There are ..." with a plural`;
    if (group === "singular" && verb === "are") return `"there are" goes with plural nouns: "There is ..." with a / an, one or an uncountable noun (some rice)`;
  }
  return undefined;
}

export function checkCountability(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const s = sets(ctx);
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          for (const sentence of f.text.split(/(?<=[.!?])\s+/)) {
            const t = tokenize(sentence);
            const add = (rule: string, message: string, severity?: "warning") => problems.push({ rule, file, id: ex.id, ...(severity ? { severity } : {}), message: `${f.field} "${sentence.trim()}": ${message}` });
            const question = /\?\s*$/.test(sentence.trim()) || /^(?:is|are|was|were|do|does|did|can|could|will|would|should|must|have|has)$/.test(t[0] ?? ""); // an accepted answer has no question mark
            const negative = t.some((w) => NEGATION.has(w));
            t.forEach((w, i) => {
              const h = head(t, i + 1, s);
              if (w === "many" && h && s.uncountable.has(h.word)) add("many-uncountable", `"many" goes with plural nouns; "${h.word}" is uncountable: use "much" (not much ${h.word}) or "a lot of ${h.word}".`);
              if (w === "much" && h && s.plural.has(h.word)) add("much-plural", `"much" goes with uncountable nouns; "${h.word}" is plural: use "many" or "a lot of ${h.word}".`);
              if (w === "much" && h && s.uncountable.has(h.word) && !negative && !question && !["too", "so", "as", "very", "how", "that", "this"].includes(t[i - 1] ?? "") && t[0] !== "how") add("much-positive", `"much" in a plain statement sounds unnatural: say "a lot of ${h.word}".`, "warning");
              if ((w === "a" || w === "an") && t[i + 1] !== "little" && h && s.uncountable.has(h.word) && (t[h.at + 1] === undefined || STOP.has(t[h.at + 1]))) add("a-uncountable", `"${h.word}" is uncountable: no "${w}" (say "some ${h.word}", or "a bottle of ..." for a container).`);
              const stem = [w.replace(/s$/, ""), w.replace(/es$/, "")].find((x) => x !== w && s.uncountable.has(x));
              const verbPosition = ["it", "he", "she", ...NAMES].includes(t[i - 1] ?? "") || (["and", "who", "that", "which"].includes(t[i - 1] ?? "") && s.verbs.has(stem ?? "")) || (FREQUENCY.has(t[i - 1] ?? "") && ["it", "he", "she", ...NAMES].includes(t[i - 2] ?? "")); // "It rains", "Mali waters the park", "He goes to bed and sleeps", "a friend who sleeps badly" (and / who / that / which + a bank verb)
              const possessed = new RegExp(String.raw`[A-Za-z]+['’]s\s+${w}\b`, "i").test(sentence); // "Leo's homeworks": the tokenizer drops the 's, the raw text keeps it
              const verbAlone = t.length === 1 && s.verbs.has(stem ?? ""); // "rains" as the one-word answer of a fill_blank, when the bank also has the verb rain
              if (stem && !s.uncountable.has(w) && !verbAlone && (!verbPosition || possessed)) add("uncountable-plural", `"${w}" does not exist: "${stem}" is uncountable (no plural).`);
              if (w === "some" && negative && !question && !t.includes("of")) add("some-any-use", `"some" in a negative: "any" is usual ("I don't have any money"), but "some" can be right in a polite offer.`, "warning");
              if (w === "any" && i > 0 && !negative && !question && !t.includes("if") && t[i - 1] !== "of") add("some-any-use", `"any" in a plain statement means "whichever" ("any day"): for "a few / a little" use "some".`, "warning");
            });
            const why = thereAgreement(t, s);
            if (why) add("there-agreement", `${why}.`);
          }
        }
      }
    }
  }
  return problems;
}
