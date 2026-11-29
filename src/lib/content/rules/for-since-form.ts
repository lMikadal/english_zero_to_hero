// Rule "for-since-form" (ERROR): the classic mistakes of Thai learners with for and since (taught on day 162):
//   "since two years" (since + a LENGTH of time; "since two years ago" is fine), "for 2019" / "for last year" (for + a POINT in time),
//   "I live here since 2019" / "I live in Bangkok for ten years" (present simple of live / work / know / teach with since or for + years: use the present perfect),
//   "How long do you live here?" / "How long does she know Ann?" (How long + do/does + live / know: How long have you lived ...?).
// Read in every learner-facing English text and accepted answer except grammar cards (a card shows the mistake on purpose).
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { checkedEnglish } from "./grammar-not-yet";
import { tokenize } from "./lexicon";

export const FOR_SINCE_FORM_RULE = "for-since-form";
const NUM = "(?:a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|fifty|hundred|several|many|\\d+)";
const UNIT = "(?:second|minute|hour|day|week|month|year|decade|century)s?";
const LONG_UNIT = "(?:month|year|decade|century)s?";
const STATIVE = /^(?:live|lives|work|works|know|knows|teach|teaches|have|has)$/;
const NOT_PRESENT_CONTEXT = new Set(["have", "has", "had", "to", "will", "can", "could", "would", "should", "must", "did", "does", "do", "was", "were", "be", "been", "lasts", "last", "going"]);

export function checkForSinceForm(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          for (const sentence of f.text.split(/(?<=[.!?])\s+|\n+/)) {
            const s = sentence.replace(/[’]/g, "'").toLowerCase();
            const t = tokenize(sentence);
            const add = (message: string) => problems.push({ rule: FOR_SINCE_FORM_RULE, file, id: ex.id, message: `${f.field} "${sentence.trim()}": ${message}` });
            if (new RegExp(`\\bsince\\s+${NUM}\\s+${UNIT}\\b(?!\\s+ago)`).test(s)) add(`"since" goes with a starting POINT (since 2019, since March, since Monday); for a length of time use "for" ("for two years").`);
            else if (/\bfor\s+(?:(?:19|20)\d\d|last\s+\w+|yesterday)\b/.test(s)) add(`"for" goes with a LENGTH of time (for two years); for a starting point use "since" ("since 2019", "since last year").`);
            const i = t.findIndex((w) => STATIVE.test(w));
            const presentUse = i >= 0 && !t.slice(0, i).some((w) => NOT_PRESENT_CONTEXT.has(w)) && !t.slice(0, i + 1).some((w) => w === "how");
            if (presentUse && i > 0 && (/\bsince\s+\w+/.test(s) || new RegExp(`\\bfor\\s+${NUM}\\s+${LONG_UNIT}\\b`).test(s)) && !t.some((w) => NOT_PRESENT_CONTEXT.has(w) && w !== "does" && w !== "do")) {
              add(`a state that started in the past and goes on now needs the present perfect ("I have lived here since 2019", "I have lived here for ten years"), not the present simple.`);
            }
            if (/\bhow\s+long\s+(?:do|does)\s+\w+\s+(?:live|know)\b/.test(s)) add(`ask "How long have you lived here?" / "How long have you known Ann?" (present perfect), not "How long do you live ...?".`);
          }
        }
      }
    }
  }
  return problems;
}
