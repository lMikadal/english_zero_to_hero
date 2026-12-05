// Rules for the second conditional, past ability and -ed / -ing adjectives (weeks 30-31), the classic mistakes of Thai learners.
// Read in every learner-facing English text and accepted answer; grammar cards are skipped (a card shows the mistake on purpose).
//  "second-conditional-form" (ERROR)   would / wouldn't right after if + subject ("If I would have money", "If I would be rich"): the if clause
//                                      takes the past. Not reported: "If you would like ...", an indirect question ("I do not know if he would come").
//  "if-i-were-form"          (WARNING) "If I was you": the advice phrase is fixed as "If I were you". Other "if I / he / she was" is common
//                                      spoken English and is NOT reported (accept it as an extra answer; the model answer uses were).
//  "could-able-form"         (ERROR)   "could to swim" (no to after could) and "was able open" (able needs to).
//  "could-single-achievement"(WARNING) affirmative could for one finished achievement ("Yesterday I could finish it", "Finally I could open it"):
//                                      English uses was able to / managed to. couldn't is right for both; could + see / hear / feel / smell /
//                                      taste / remember / understand is right; a general ability ("I could swim when I was six") is right.
//  "ed-ing-feeling"          (WARNING) I / we + be / feel + an -ing adjective ("I am boring" for เบื่อ), anyone + feel + -ing, and a thing
//                                      (film, book, lesson ...) + be + an -ed adjective. "I am a boring person" needs ED_ING_FEELING_ALLOWED (allowlists.ts).
import { PARTICIPLES } from "@/lib/answers/equivalents";
import type { Problem } from "../loader";
import { ED_ING_FEELING_ALLOWED } from "./allowlists";
import type { RuleContext } from "./context";
import { CLAUSE_SUBJECT, checkedEnglish, hasConditionIf } from "./grammar-not-yet";

export const SECOND_CONDITIONAL_FORM_RULE = "second-conditional-form";
export const IF_I_WERE_FORM_RULE = "if-i-were-form";
export const COULD_ABLE_FORM_RULE = "could-able-form";
export const COULD_SINGLE_ACHIEVEMENT_RULE = "could-single-achievement";
export const ED_ING_FEELING_RULE = "ed-ing-feeling";

type Found = { rule: string; message: string; severity?: "warning" };
type Finder = (s: string) => Found[];

function run(ctx: RuleContext, find: Finder, allowed: Readonly<Record<string, string>> = {}): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note" || allowed[ex.id] !== undefined) continue;
        for (const f of checkedEnglish(ex)) {
          for (const raw of f.text.split(/(?<=[.!?])\s+|\n+/)) {
            const s = raw.replace(/[’]/g, "'").toLowerCase();
            for (const x of find(s)) problems.push({ rule: x.rule, file, id: ex.id, ...(x.severity ? { severity: x.severity } : {}), message: `${f.field} "${raw.trim()}": ${x.message}` });
          }
        }
      }
    }
  }
  return problems;
}

// would have + a participle in the if clause is the third conditional, reported by third-conditional-form (one report, a better example)
const WOULD_IN_IF = new RegExp(`\\bif\\s+${CLAUSE_SUBJECT}\\s+(?:would|wouldn't)\\b(?!\\s+(?:like|love)\\b)(?!\\s+(?:not\\s+)?have\\s+(?:[a-z]+ed|${[...PARTICIPLES].join("|")})\\b)`);
export const checkSecondConditionalForm = (ctx: RuleContext): Problem[] => run(ctx, (s) => {
  const out: Found[] = [];
  if (WOULD_IN_IF.test(s) && hasConditionIf(s)) out.push({ rule: SECOND_CONDITIONAL_FORM_RULE, message: `the if clause takes the PAST, and would goes in the other clause: "If I had money, I would buy a car", never "If I would have money".` });
  if (/\bif\s+i\s+was\s+you\b/.test(s)) out.push({ rule: IF_I_WERE_FORM_RULE, severity: "warning", message: `the advice phrase is fixed: "If I were you, I would ..." (not "If I was you").` });
  return out;
});

const SINGLE_OCCASION = /\b(?:yesterday|last\s+night|this\s+morning|finally|in\s+the\s+end|at\s+last)\b/;
const PERCEPTION = new Set(["see", "hear", "feel", "smell", "taste", "remember", "understand"]);
export const checkCouldAbleForm = (ctx: RuleContext): Problem[] => run(ctx, (s) => {
  const out: Found[] = [];
  if (/\bcould(?:n't|\s+not)?\s+to\s+[a-z]+/.test(s)) out.push({ rule: COULD_ABLE_FORM_RULE, message: `after could the verb is the base form with no "to": "I could swim", never "I could to swim".` });
  else if (/\b(?:am|is|are|was|were|be|been|isn't|aren't|wasn't|weren't)\s+(?:not\s+)?able\s+(?!to\b)[a-z]+/.test(s)) out.push({ rule: COULD_ABLE_FORM_RULE, message: `"able" needs "to": "He was able to open the door", never "was able open".` });
  // so that + subject + could is a purpose ("so that she could protect her account", week 44), not an achievement
  const achievement = [...s.matchAll(/\b([a-z]+)\s+could\s+([a-z]+)/g)].some((m) => m[1] !== "if" && m[2] !== "not" && !PERCEPTION.has(m[2]) && !new RegExp(`\\bso\\s+that\\s+(?:[a-z]+\\s+)?${m[1]}\\s+could\\b`).test(s));
  if (achievement && SINGLE_OCCASION.test(s) && !/^\s*could\b/.test(s)) out.push({ rule: COULD_SINGLE_ACHIEVEMENT_RULE, severity: "warning", message: `one finished achievement takes "was able to" / "managed to" ("Yesterday I was able to finish it"); "could" is for a general ability ("I could swim when I was six"). "couldn't" is right for both.` });
  return out;
});

const ING = "boring|interesting|exciting|tiring|surprising|confusing|relaxing|embarrassing|frightening|annoying|disappointing|worrying|amazing";
const ED = "bored|interested|excited|tired|surprised|confused|relaxed|embarrassed|frightened|annoyed|disappointed|worried|amazed";
const THINGS = "film|movie|book|lesson|class|game|match|story|trip|job|news|show|concert|party|test|exam|homework|journey|day|weather";
const I_ING = new RegExp(`\\b(?:i|we)\\s+(?:am|are|was|were|'m|'re)\\s+(?:not\\s+)?(?:very\\s+|so\\s+|really\\s+|a\\s+little\\s+)?(?:${ING})\\b(?!\\s+(?:person|people|man|woman|boy|girl|teacher|student|friend)\\b)`);
const FEEL_ING = new RegExp(`\\b(?:feel|feels|felt)\\s+(?:very\\s+|so\\s+|really\\s+|a\\s+little\\s+)?(?:${ING})\\b`);
const THING_ED = new RegExp(`\\b(?:${THINGS})\\s+(?:is|are|was|were)\\s+(?:not\\s+)?(?:very\\s+|so\\s+|really\\s+)?(?:${ED})\\b`);
export const checkEdIngFeeling = (ctx: RuleContext): Problem[] => run(ctx, (s) => {
  if (I_ING.test(s) || FEEL_ING.test(s)) return [{ rule: ED_ING_FEELING_RULE, severity: "warning", message: `a feeling takes the -ed adjective ("I am bored", "I feel tired"); the -ing adjective describes what causes it ("The film is boring"). If the sentence really means "I am a boring person", add the exercise id to ED_ING_FEELING_ALLOWED in allowlists.ts.` }];
  if (THING_ED.test(s)) return [{ rule: ED_ING_FEELING_RULE, severity: "warning", message: `a thing takes the -ing adjective ("The film is boring"); the -ed adjective is how a person feels ("I am bored").` }];
  return [];
}, ED_ING_FEELING_ALLOWED);
