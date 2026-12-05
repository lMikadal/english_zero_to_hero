// Rules for the present continuous for a fixed future arrangement (day 198: "I am meeting Ann on Friday").
//  "future-forms-accept" (ERROR)   a translate_th_en item that accepts a present continuous with a future time expression must also accept
//                                  "going to": Thai จะ ... does not choose between the two (and the writing note also lists "will" where
//                                  it is correct; "will" is not demanded because it is wrong for some arrangements).
//  "pc-future-time"      (WARNING) Thai with จะ whose model answer (accept[0]) is a present continuous WITHOUT a future time expression:
//                                  without the time, "I am meeting Ann" reads as now. Add the time to both sides, or use going to.
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { FUTURE_MARK, isPresentContinuousFuture, presentContinuousVerbs } from "./grammar-not-yet";

export const FUTURE_FORMS_ACCEPT_RULE = "future-forms-accept";
export const PC_FUTURE_TIME_RULE = "pc-future-time";
const lower = (s: string) => s.replace(/[’]/g, "'").toLowerCase();

export function checkFutureFormsAccept(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en") continue;
        const answers = ex.accept.map(lower);
        // "I'm looking forward to ..." is a feeling now, not an arrangement: no going to form exists for it (review PR 125)
        const pc = answers.find((a) => !/\blooking\s+forward\s+to\b/.test(a) && isPresentContinuousFuture(a));
        if (!pc || answers.some((a) => /\bgoing\s+to\b/.test(a))) continue;
        problems.push({
          rule: FUTURE_FORMS_ACCEPT_RULE, file, id: ex.id,
          message: `accept has the present continuous for the future ("${pc}") but no answer with "going to". Thai จะ ... allows both: add the "going to" answer (and "will" where it is correct).`,
        });
      }
    }
  }
  return problems;
}

export function checkPcFutureTime(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en" || !/จะ/.test(ex.th)) continue;
        const model = lower(ex.accept[0]);
        if (presentContinuousVerbs(model).length === 0 || /\bgoing\s+to\b/.test(model) || FUTURE_MARK.test(model)) continue;
        problems.push({
          rule: PC_FUTURE_TIME_RULE, file, id: ex.id, severity: "warning",
          message: `th "${ex.th}" has จะ and the model answer "${ex.accept[0]}" is a present continuous without a future time expression: without the time it reads as "now". Add the time (tomorrow, on Friday, next week) to the Thai and the English, or make "going to" the model answer.`,
        });
      }
    }
  }
  return problems;
}
