// Rules "manner-adverb-form" and "too-enough-form" (ERRORS), week 24-25 (days 164 and 170). Read in every learner-facing English text and accepted answer except
// grammar cards; an EXTRA accepted answer may use the US-informal "sings good" (never a model answer).
//   manner-adverb-form: a base adjective right after a manner verb where the adverb differs ("drives careful", "speaks quick", "sings good": forms.adverb of the bank
//                       entry), the made-up adverbs (fastly, goodly), "hardly" as the adverb of hard ("works hardly"), "more good / more fast / more well / more hard".
//   too-enough-form:    "too much + adjective" (too much expensive), "enough + adjective" (enough big), "too + adjective + enough".
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { checkedEnglish, isExtraAccept } from "./grammar-not-yet";
import { tokenize } from "./lexicon";

export const MANNER_ADVERB_FORM_RULE = "manner-adverb-form";
export const TOO_ENOUGH_FORM_RULE = "too-enough-form";
const MANNER_VERBS = new Set(["drive", "drives", "drove", "driving", "speak", "speaks", "spoke", "speaking", "talk", "talks", "talked", "talking", "sing", "sings", "sang", "singing", "work", "works", "worked", "working", "walk", "walks", "walked", "walking",
  "run", "runs", "ran", "running", "write", "writes", "wrote", "writing", "play", "plays", "played", "playing", "cook", "cooks", "cooked", "cooking", "listen", "listens", "listened", "listening", "dance", "dances", "danced", "dancing", "swim", "swims", "swam", "swimming", "answer", "answers", "answered", "move", "moves", "moved"]);

export function checkMannerAdverbForm(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const adverbOf = new Map<string, string>(); // adjective -> its adverb, when they differ
  const adjectives = new Set<string>();
  for (const { item } of ctx.bank.values()) {
    if (item.pos !== "adjective") continue;
    const w = item.word.toLowerCase();
    adjectives.add(w);
    const adv = item.forms?.adverb?.toLowerCase();
    if (adv && adv !== w) adverbOf.set(w, adv);
  }
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          for (const sentence of f.text.split(/(?<=[.!?])\s+|\n+/)) {
            const t = tokenize(sentence);
            const add = (rule: string, message: string) => problems.push({ rule, file, id: ex.id, message: `${f.field} "${sentence.trim()}": ${message}` });
            if (!isExtraAccept(ex, f.field)) {
              t.forEach((w, i) => {
                if (MANNER_VERBS.has(w) && adverbOf.has(t[i + 1] ?? "")) add(MANNER_ADVERB_FORM_RULE, `after "${w}" use the adverb "${adverbOf.get(t[i + 1])}", not the adjective "${t[i + 1]}" ("He drives carefully", "She sings well").`);
              });
              if (/\bmore\s+(?:fast|good|well|hard|early|late)\b/i.test(sentence)) add(MANNER_ADVERB_FORM_RULE, `the comparative of fast / hard / early / late is faster / harder / earlier / later; of well it is better ("She runs faster", "She sings better").`);
            }
            if (/\b(?:fastly|goodly|harder?ly|earlily|latly)\b/i.test(sentence)) add(MANNER_ADVERB_FORM_RULE, `"fast", "hard", "early" and "late" are adverbs too; the adverb of "good" is "well" (not "goodly" / "fastly").`);
            if (/\b(?:work|works|worked|study|studies|studied|try|tries|tried|play|plays|played|practise|practises|train|trains)\s+hardly\b/i.test(sentence)) add(MANNER_ADVERB_FORM_RULE, `"hardly" means almost not at all; the adverb of "hard" is "hard" ("He works hard").`);
            if (/\btoo\s+much\s+(\w+)/i.test(sentence) && adjectives.has((/\btoo\s+much\s+(\w+)/i.exec(sentence)![1]).toLowerCase())) add(TOO_ENOUGH_FORM_RULE, `"too" goes straight before an adjective ("too expensive"); "too much" goes before a noun ("too much money").`);
            if (t.some((w, i) => w === "enough" && adjectives.has(t[i + 1] ?? ""))) add(TOO_ENOUGH_FORM_RULE, `"enough" goes AFTER an adjective ("big enough") and BEFORE a noun ("enough money").`);
            if (t.some((w, i) => w === "too" && adjectives.has(t[i + 1] ?? "") && t[i + 2] === "enough")) add(TOO_ENOUGH_FORM_RULE, `"too ... enough" cannot go together: say "too big" or "big enough".`);
          }
        }
      }
    }
  }
  return problems;
}
