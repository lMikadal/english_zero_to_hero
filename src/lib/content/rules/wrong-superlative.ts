// Two rules on the superlative, from the vocab bank table (each adjective lists `forms.superlative`), mirroring wrong-comparative:
//  - "wrong-superlative" (ERROR): a short adjective never takes "most" (most big, most biggest, most best, most good), a long adjective ("most expensive")
//    never takes -est (expensivest, beautifulest), and the invented forms (goodest, baddest, worstest, "most bad") are wrong. TWO_FORM_ADJECTIVES (clever, polite ...)
//    take both. "most people", "most of the", "at most" stay legal: only "most" + a bank adjective / a superlative is looked at.
//  - "missing-the-superlative" (WARNING, not an error): a superlative takes "the" or a possessive ("the tallest boy", "my best friend"; "Leo's best friend").
//    Not an error because the adverb use ("I like it best") and the bare predicate ("Who is tallest?") are English: they are skipped when the superlative ends the sentence.
// Read in every learner-facing English and every accepted answer.
import type { Problem } from "../loader";
import { PROPER_NAMES } from "./allowlists";
import type { RuleContext } from "./context";
import { checkedEnglish } from "./grammar-not-yet";
import { tokenize } from "./lexicon";
import { TWO_FORM_ADJECTIVES } from "./wrong-comparative";

export const WRONG_SUPERLATIVE_RULE = "wrong-superlative";
export const MISSING_THE_SUPERLATIVE_RULE = "missing-the-superlative";
const ALWAYS_WRONG = ["goodest", "baddest", "worstest", "most good", "most bad", "most worst", "most best", "most better", "most worse"];
const BEFORE_OK = new Set(["the", "my", "your", "his", "her", "our", "their", "its", "of", "a", "an", ...PROPER_NAMES.map((n) => n.toLowerCase())]);

type Tables = { wrong: Map<string, string>; superlatives: Set<string>; mostAdjectives: Set<string> };
function tables(ctx: RuleContext): Tables {
  const wrong = new Map<string, string>(ALWAYS_WRONG.map((w) => [w, `${w} is not English: say "best" / "worst" (good, bad)`]));
  const superlatives = new Set<string>(), mostAdjectives = new Set<string>();
  for (const { item } of ctx.bank.values()) {
    if (item.pos !== "adjective" || !item.forms?.superlative) continue;
    const adj = item.word.toLowerCase(), sup = item.forms.superlative.toLowerCase();
    if (sup.startsWith("most ")) {
      mostAdjectives.add(adj);
      for (const f of [`${adj}est`, `${adj}st`, `${adj}${adj.slice(-1)}est`, /[^aeiou]y$/.test(adj) ? `${adj.slice(0, -1)}iest` : `${adj}iest`]) wrong.set(f, `"${adj}" is a long adjective: say "${sup}", not "${f}"`);
    } else {
      superlatives.add(sup);
      if (!TWO_FORM_ADJECTIVES.includes(adj)) wrong.set(`most ${adj}`, `"${adj}" takes -est: say "${sup}", not "most ${adj}"`);
      wrong.set(`most ${sup}`, `"most" and "${sup}" together say it twice: say "${sup}"`);
      if (![`${adj}est`, `${adj}st`].includes(sup) && !/iest$|(.)\1est$/.test(sup)) wrong.set(`${adj}est`, `the superlative of "${adj}" is "${sup}", not "${adj}est"`);
    }
  }
  return { wrong, superlatives, mostAdjectives };
}

export function checkWrongSuperlative(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const { wrong } = tables(ctx);
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          for (const sentence of f.text.split(/(?<=[.!?])\s+/)) {
            const t = tokenize(sentence);
            for (let i = 0; i < t.length; i++) {
              const one = wrong.get(t[i]), two = i + 1 < t.length ? wrong.get(`${t[i]} ${t[i + 1]}`) : undefined;
              const why = one ?? two;
              if (why) { problems.push({ rule: WRONG_SUPERLATIVE_RULE, file, id: ex.id, message: `${f.field} "${sentence.trim()}": ${why}.` }); break; }
            }
          }
        }
      }
    }
  }
  return problems;
}

export function checkMissingTheSuperlative(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const { superlatives, mostAdjectives } = tables(ctx);
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          for (const sentence of f.text.split(/(?<=[.!?])\s+/)) {
            const t = tokenize(sentence);
            t.forEach((w, i) => {
              const single = superlatives.has(w);
              const most = w === "most" && mostAdjectives.has(t[i + 1] ?? "");
              if (!single && !most) return;
              const end = most ? i + 1 : i;
              if (end === t.length - 1) return; // the adverb use and the bare predicate: "I like it best", "Who is tallest?"
              if (BEFORE_OK.has(t[i - 1] ?? "")) return;
              if (new RegExp(String.raw`['’]s\s+${t.slice(i, end + 1).join("\\s+")}\b`, "i").test(sentence)) return; // "my mother's best friend": a possessive noun
              problems.push({ rule: MISSING_THE_SUPERLATIVE_RULE, file, id: ex.id, severity: "warning", message: `${f.field} "${sentence.trim()}": a superlative takes "the" ("the ${t.slice(i, end + 1).join(" ")}") or a possessive ("my best friend").` });
            });
          }
        }
      }
    }
  }
  return problems;
}

const GROUPS = new Set(["class", "family", "world", "town", "school", "city", "country", "village", "street", "house"]);
const NUMBERS = new Set(["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"]);
export const SUPERLATIVE_GROUP_RULE = "superlative-group";

/** "the oldest of the family" -> in; "the strongest in the three" -> of (WARNING). Only sentences that have a superlative are read. */
export function checkSuperlativeGroup(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const { superlatives, mostAdjectives } = tables(ctx);
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          for (const sentence of f.text.split(/(?<=[.!?])\s+/)) {
            const t = tokenize(sentence);
            const has = t.some((w, i) => superlatives.has(w) || (w === "most" && mostAdjectives.has(t[i + 1] ?? "")));
            if (!has) continue;
            const bad = t.findIndex((w, i) => (w === "of" && t[i + 1] === "the" && GROUPS.has(t[i + 2] ?? "")) || (w === "in" && t[i + 1] === "the" && NUMBERS.has(t[i + 2] ?? "")));
            if (bad < 0) continue;
            const wrongWord = t[bad], fix = wrongWord === "of" ? "in" : "of";
            problems.push({ rule: SUPERLATIVE_GROUP_RULE, file, id: ex.id, severity: "warning", message: `${f.field} "${sentence.trim()}": after a superlative a group of places or people takes "in" (the oldest in the family) and a number takes "of" (the strongest of the three): use "${fix}" instead of "${wrongWord}".` });
          }
        }
      }
    }
  }
  return problems;
}
