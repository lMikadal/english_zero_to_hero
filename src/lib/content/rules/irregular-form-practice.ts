// Rule "irregular-form-practice" (WARNING): an irregular past form is learnt by use. Every form of IRREGULAR_PAST_DAYS whose teaching day has
// a lesson must appear at least 3 times in the learner-facing English of its week (not in a choice list, a question, or a card)
// and be PRODUCED at least once: the answer of a fill_blank, the model answer of a translate_th_en or arrange_words, or a dictation.
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { IRREGULAR_PAST_DAYS } from "./grammar-not-yet";
import { learnerEnglish } from "./learner-text";
import { tokenize } from "./lexicon";

export const IRREGULAR_FORM_PRACTICE_RULE = "irregular-form-practice";
export const MIN_USES = 3;

export function checkIrregularFormPractice(ctx: RuleContext): Problem[] {
  return checkFormPractice(ctx, IRREGULAR_PAST_DAYS, IRREGULAR_FORM_PRACTICE_RULE, "the irregular past");
}

/** Shared by irregular-form-practice and participle-practice: every form of `table` whose day has a lesson needs MIN_USES uses in its week and one production item. */
export function checkFormPractice(ctx: RuleContext, table: Readonly<Record<string, number>>, rule: string, label: string): Problem[] {
  const problems: Problem[] = [];
  for (const [form, day] of Object.entries(table)) {
    const home = ctx.lessons.find((l) => l.lesson.day === day);
    if (!home) continue;
    const week = ctx.lessons.filter((l) => l.lesson.week === home.lesson.week);
    let uses = 0, produced = 0;
    for (const { lesson } of week) {
      for (const section of lesson.sections) {
        for (const ex of section.exercises) {
          if (ex.type === "grammar_note" || ex.type === "vocab_match") continue;
          for (const f of learnerEnglish(ex)) {
            if (f.bilingual || f.drill || /choices/.test(f.field)) continue;
            uses += tokenize(f.text).filter((t) => t === form).length;
          }
          const answers = ex.type === "fill_blank" ? ex.answer : ex.type === "translate_th_en" ? [ex.accept[0]] : ex.type === "arrange_words" ? [ex.answer] : ex.type === "dictation" ? [ex.audioText] : [];
          if (answers.some((a) => tokenize(a).includes(form))) produced++;
        }
      }
    }
    if (uses >= MIN_USES && produced >= 1) continue;
    problems.push({
      rule, file: home.file, id: `d${String(day).padStart(3, "0")}`, severity: "warning",
      message: `${label} "${form}" (taught on day ${day}) is used ${uses} time(s) and produced in ${produced} production item(s) in week ${home.lesson.week}: it needs at least ${MIN_USES} uses and one production item (a fill_blank answer, a translation or arrange model answer, or a dictation). Add it to an existing item.`,
    });
  }
  return problems;
}
