// Rules of weeks 26-27 (days 176-189), all ERRORS unless marked: the classic mistakes of Thai learners.
//   past-continuous-form   "I were cooking", "They was swimming" (was / were agreement).
//   used-to-form           "I use to ..." without did, "didn't used to" (the model says "didn't use to"; an EXTRA accepted answer may use "didn't used to"),
//                          "used to" + -ing, "used to" with a finished count ("three times": a habit is not counted; "twice a week / every month / per year"
//                          is a frequency and passes), "be used to" (not taught). "What do you use to clean it?" (use + to of purpose) is not the habit.
//   gerund-infinitive-form the pattern table is the bank: forms.pattern "ing" (enjoy, finish, stop, mind ...), "to" (want, hope, decide ...), "both" (like, love, hate).
//                          "enjoy to swim", "finished to eat", "want swimming", "decided going"; "stop to + verb" is a WARNING (a different meaning, not taught).
//                          "suggest me / you / him ... to go" is an error (suggest going); "keep to the left" (to + a noun phrase) passes.
//   few-little-form        "a few money" / "a few water", "a little friends"; WARNING: a bare "few friends" / "little money" (the negative meaning is not taught).
//   because-so-form        "Because I was tired, so I slept" (Thai เพราะ ... จึง ...: one connector only), "because of it rained" (because of + a NOUN).
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { checkedEnglish, isExtraAccept } from "./grammar-not-yet";
import { surfaceForms, tokenize } from "./lexicon";

export const PAST_CONTINUOUS_FORM_RULE = "past-continuous-form";
export const USED_TO_FORM_RULE = "used-to-form";
export const GERUND_INFINITIVE_FORM_RULE = "gerund-infinitive-form";
export const FEW_LITTLE_FORM_RULE = "few-little-form";
export const BECAUSE_SO_FORM_RULE = "because-so-form";
const PERSON_OBJECTS = new Set(["me", "you", "him", "her", "us", "them"]);
const NOUN_PHRASE_STARTS = new Set(["the", "a", "an", "my", "your", "his", "her", "our", "their", "this", "that", "these", "those"]);

export function checkPatternForms(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const ingVerbs = new Set<string>(), toVerbs = new Set<string>(), ingForms = new Set<string>(), uncountable = new Set<string>(), plurals = new Set<string>();
  for (const { item } of ctx.bank.values()) {
    const base = item.word.toLowerCase();
    if (item.pos === "verb") {
      for (const f of surfaceForms(item)) {
        if (/ing$/.test(f) && f !== base) ingForms.add(f);
        else if (item.forms?.pattern === "ing") ingVerbs.add(f);
        else if (item.forms?.pattern === "to") toVerbs.add(f);
      }
    }
    if (item.pos === "noun") {
      if (item.countability === "uncountable") uncountable.add(base);
      else for (const f of surfaceForms(item)) if (f !== base) plurals.add(f);
    }
  }
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          for (const sentence of f.text.replace(/[’]/g, "'").split(/(?<=[.!?])\s+|\n+/)) {
            const s = sentence.toLowerCase();
            const t = tokenize(sentence);
            const add = (rule: string, message: string, severity?: "warning") => problems.push({ rule, file, id: ex.id, ...(severity ? { severity } : {}), message: `${f.field} "${sentence.trim()}": ${message}` });
            const extra = isExtraAccept(ex, f.field);
            if (/\b(?:i|he|she|it)\s+were\s+(?:not\s+)?(?!king\b|interesting\b|boring\b)[a-z]+ing\b/.test(s) || /\b(?:you|we|they)\s+was\s+(?:not\s+)?[a-z]+ing\b/.test(s)) add(PAST_CONTINUOUS_FORM_RULE, `"was" goes with I / he / she / it and "were" with you / we / they ("I was cooking", "They were swimming").`);
            // "What do you use to clean it?", "Which pan do you use to cook?": use + to of purpose after a what / which object, not the habit
            const purposeQuestion = /\b(?:what|which(?:\s+\w+)?)\s+(?:do|does|can|could|should|will)\s+(?:i|you|he|she|it|we|they)\s+use\s+to\b/.test(s);
            if (!purposeQuestion && /\b(?:i|you|he|she|it|we|they)\s+use\s+to\b/.test(s) && !/\bdid(?:n't|\s+not)?\b/.test(s)) add(USED_TO_FORM_RULE, `the habit is "used to" ("I used to play"); after did / didn't it is "use to" ("Did you use to swim?").`);
            if (!extra && /\bdid(?:n't|\s+not)?\s+(?:\w+\s+)?used\s+to\b/.test(s)) add(USED_TO_FORM_RULE, `after did / didn't write "use to" ("I didn't use to cook", "Did you use to swim?"); "didn't used to" is only an extra accepted answer.`);
            if (/\bused\s+to\s+[a-z]+ing\b/.test(s) && !/\b(?:am|is|are|was|were|i'm|you're|we're|they're|he's|she's|it's)\s+(?:not\s+)?used\s+to\b/.test(s)) add(USED_TO_FORM_RULE, `"used to" is followed by the base verb ("I used to play"), not -ing.`);
            // a count followed by a / an / every / per is how often the habit happened ("used to swim twice a week"), not a finished count
            if (/\bused\s+to\b[^.?!]*\b(?:once|twice|\w+\s+times)\b(?!\s+(?:a|an|every|per)\b)/.test(s)) add(USED_TO_FORM_RULE, `"used to" is a habit, not a counted event: for "three times" use the past simple ("I went there three times").`);
            if (/\b(?:am|is|are|was|were|i'm|you're|we're|they're|he's|she's|it's)\s+(?:not\s+)?used\s+to\b/.test(s)) add(USED_TO_FORM_RULE, `"be used to + -ing" (I am used to cooking) is not taught; "used to + a base verb" is the past habit.`);
            t.forEach((w, i) => {
              // "suggest me to go": Thai แนะนำให้ฉันไป; English is "suggest going" ("suggested it to Leo" has no person + to + verb, so "it" is not listed)
              if (/^suggest(?:s|ed|ing)?$/.test(w) && PERSON_OBJECTS.has(t[i + 1] ?? "") && t[i + 2] === "to") add(GERUND_INFINITIVE_FORM_RULE, `"suggest" has no person + to: say "suggest going" ("Dan suggests going early"), not "suggest ${t[i + 1]} to go".`);
              // "keep to the left": to + a noun phrase is a preposition, not the to of a verb
              if (ingVerbs.has(w) && t[i + 1] === "to" && t[i + 2] !== undefined && !ingForms.has(t[i + 2]) && !NOUN_PHRASE_STARTS.has(t[i + 2])) {
                if (w.startsWith("stop")) add(GERUND_INFINITIVE_FORM_RULE, `"stop to + verb" means stop in order to (a different meaning, not taught); "stop swimming" is the habit of day 183.`, "warning");
                else add(GERUND_INFINITIVE_FORM_RULE, `"${w}" is followed by a verb-ing, not "to" ("enjoy swimming", "finish cooking").`);
              }
              if (toVerbs.has(w) && ingForms.has(t[i + 1] ?? "")) add(GERUND_INFINITIVE_FORM_RULE, `"${w}" is followed by "to" + a base verb, not a verb-ing ("want to swim", "decide to go").`);
              if (w === "a" && t[i + 1] === "few" && uncountable.has(t[i + 2] ?? "")) add(FEW_LITTLE_FORM_RULE, `"a few" goes with plural nouns (a few friends); with "${t[i + 2]}" (uncountable) say "a little".`);
              if (w === "a" && t[i + 1] === "little" && plurals.has(t[i + 2] ?? "")) add(FEW_LITTLE_FORM_RULE, `"a little" goes with uncountable nouns (a little water); with "${t[i + 2]}" (plural) say "a few".`);
              if (w === "few" && !["a", "quite", "very", "so", "too", "only", "how", "these", "those"].includes(t[i - 1] ?? "") && plurals.has(t[i + 1] ?? "")) add(FEW_LITTLE_FORM_RULE, `a bare "few" means "not many" (negative); the course teaches "a few" (some).`, "warning");
              if (w === "little" && !["a", "quite", "very", "so", "too", "only", "how", "the", "my", "your", "this", "that"].includes(t[i - 1] ?? "") && uncountable.has(t[i + 1] ?? "")) add(FEW_LITTLE_FORM_RULE, `a bare "little" before an uncountable noun means "not much" (negative); the course teaches "a little" (some).`, "warning");
            });
            if (/^\s*because\b[^.?!]*,\s*so\b/.test(s)) add(BECAUSE_SO_FORM_RULE, `use ONE connector: "Because I was tired, I slept" or "I was tired, so I slept" (Thai เพราะ ... จึง ... has two, English has one).`);
            if (/\bbecause of\s+(?:i|you|he|she|it|we|they)\s+[a-z]+/.test(s)) add(BECAUSE_SO_FORM_RULE, `"because of" is followed by a NOUN ("because of the rain"); before a clause use "because" ("because it rained").`);
          }
        }
      }
    }
  }
  return problems;
}
