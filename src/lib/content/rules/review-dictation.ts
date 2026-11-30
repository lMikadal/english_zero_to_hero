// Rule "review-dictation" (WARNING): a review or challenge day of phase 3 onwards (day > 150) has at least one dictation.
// A whole-sentence dictation is the only item of a review day that checks listening and spelling together; spell_word (one
// word, with its Thai meaning shown) is weaker and must not replace the last one. Incident (PR #91): days 181 and 188 lost their
// only dictation when spell_word was added. Days up to 150 are not read (the rule is younger than they are).
// A warning: a challenge day may have a good reason; the reviewer decides.
import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const REVIEW_DICTATION_RULE = "review-dictation";
export const REVIEW_DICTATION_FROM_DAY = 151;

export function checkReviewDictation(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, lesson } of ctx.lessons) {
    if (lesson.day < REVIEW_DICTATION_FROM_DAY || (lesson.type !== "review" && lesson.type !== "challenge")) continue;
    if (lesson.sections.some((s) => s.exercises.some((e) => e.type === "dictation"))) continue;
    problems.push({ rule: REVIEW_DICTATION_RULE, file, severity: "warning", message: `day ${lesson.day} is a ${lesson.type} day with no dictation. Add one (two short sentences of the week's structures; every word taught by this day), in place of a spell_word if the day is full.` });
  }
  return problems;
}
