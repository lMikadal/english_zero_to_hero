// Rule "wrong-past-form" (ERROR): a verb with an irregular past has no regular -ed form. "goed", "eated", "buyed", "haved" are not English,
// and the bank must list the real past on the entry (`forms.past`), which is what stops the -ed form from being generated (lexicon.ts).
//  1. every bank verb of IRREGULAR_BASES must list its irregular past in `forms.past`;
//  2. the wrong regular forms (base + ed / d, doubled + ed) must not appear in any learner-facing English, accepted answers included
//     (a wrong form there would mark a wrong answer right).
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { checkedEnglish } from "./grammar-not-yet";
import { tokenize } from "./lexicon";

export const WRONG_PAST_FORM_RULE = "wrong-past-form";

export const IRREGULAR_BASES: Readonly<Record<string, string>> = {
  go: "went", have: "had", see: "saw", come: "came", eat: "ate", drink: "drank", take: "took", buy: "bought", make: "made", give: "gave",
  write: "wrote", meet: "met", run: "ran", swim: "swam", say: "said", pay: "paid", drive: "drove", ride: "rode", sleep: "slept", sit: "sat",
  stand: "stood", find: "found", wear: "wore", sing: "sang", draw: "drew", sell: "sold", teach: "taught", speak: "spoke",
  // the heads of the phrasal verbs of week 37 (putted on, getted up, throwed away, breaked down) and know (week 36)
  put: "put", get: "got", throw: "threw", break: "broke", know: "knew",
};
/** Real words that look like a wrong form: seed (noun), singed. */
const REAL_WORDS = new Set(["seed", "singed"]);

/** The wrong regular past forms of a base: goed, haved, writed, runned, sitted, payed ... */
export function wrongForms(base: string): string[] {
  const out = [`${base}ed`, `${base}${base.slice(-1)}ed`];
  if (base.endsWith("e")) out.push(`${base}d`);
  if (/[^aeiou]y$/.test(base)) out.push(`${base.slice(0, -1)}ied`);
  return out.filter((f) => !REAL_WORDS.has(f));
}

export function checkWrongPastForm(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, item } of ctx.bank.values()) {
    const base = item.word.toLowerCase();
    const past = IRREGULAR_BASES[base];
    if (item.pos !== "verb" || !past) continue;
    const listed = (item.forms?.past ?? "").toLowerCase().split("/").map((x) => x.trim());
    if (!listed.includes(past)) {
      problems.push({ rule: WRONG_PAST_FORM_RULE, file, id: item.id, message: `"${base}" has an irregular past: put "past": "${past}" in forms (without it the regular "${wrongForms(base)[0]}" would be generated as a valid form).` });
    }
  }
  const wrong = new Map<string, string>();
  for (const [base, past] of Object.entries(IRREGULAR_BASES)) for (const f of wrongForms(base)) wrong.set(f, `${base} → ${past}`);
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        for (const f of checkedEnglish(ex)) {
          const bad = tokenize(f.text).find((t) => wrong.has(t));
          if (bad) problems.push({ rule: WRONG_PAST_FORM_RULE, file, id: ex.id, message: `${f.field} "${f.text}": "${bad}" is not English (${wrong.get(bad)}). Use the irregular past form.` });
        }
      }
    }
  }
  for (const [id] of ctx.taughtIn) {
    const entry = ctx.bank.get(id);
    entry?.item.examples.forEach((ex, i) => {
      const bad = tokenize(ex.en).find((t) => wrong.has(t));
      if (bad && entry) problems.push({ rule: WRONG_PAST_FORM_RULE, file: entry.file, id, message: `examples[${i}] "${ex.en}": "${bad}" is not English (${wrong.get(bad)}).` });
    });
  }
  return problems;
}
