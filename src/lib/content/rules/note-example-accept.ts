// Rule "note-example-accept" (ERROR): when an example of a grammar_note card has exactly the Thai of a translate_th_en prompt of
// the same week, the card's English must be one of that prompt's accepted answers, compared the way the grader compares
// (comparableAnswer: case, punctuation, contractions and digits; no folding at all on a `strict` item). Otherwise a learner who
// types the sentence the course itself taught for that Thai is marked wrong.
// Incident (PR #91): the d181 card teaches "Have you ever visited Japan?" = คุณเคยไปญี่ปุ่นไหม, d177-write-04 accepted only "been to".
// Same week = the same `week` of the lesson files; the Thai must be identical after trimming (a card example with a note in
// brackets is another string and is not paired). The problem is reported on the translate item: the fix is adding to `accept`.
import { comparableAnswer } from "../../answers/normalize";
import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const NOTE_EXAMPLE_ACCEPT_RULE = "note-example-accept";
/**
 * Hits on days that were merged before this rule existed and that the writer of PR #91 was not allowed to edit: reported as a
 * WARNING until the owner decides (the fix is one more accepted answer). Remove the id when the item is fixed; do not add new ones.
 */
export const NOTE_EXAMPLE_ACCEPT_PENDING: readonly string[] = ["d115-write-04"];

export function checkNoteExampleAccept(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const weeks = new Map<number, typeof ctx.lessons>();
  for (const l of ctx.lessons) weeks.set(l.lesson.week, [...(weeks.get(l.lesson.week) ?? []), l]);
  for (const lessons of weeks.values()) {
    const cards = new Map<string, { en: string; id: string }[]>(); // Thai -> the card examples that carry it
    for (const { lesson } of lessons) {
      for (const section of lesson.sections) {
        for (const ex of section.exercises) {
          if (ex.type !== "grammar_note") continue;
          for (const e of ex.examples) cards.set(e.th.trim(), [...(cards.get(e.th.trim()) ?? []), { en: e.en, id: ex.id }]);
        }
      }
    }
    if (cards.size === 0) continue;
    for (const { file, lesson } of lessons) {
      for (const section of lesson.sections) {
        for (const ex of section.exercises) {
          if (ex.type !== "translate_th_en") continue;
          const accepted = new Set(ex.accept.map((a) => comparableAnswer(a, ex.strict)));
          const seen = new Set<string>();
          for (const card of cards.get(ex.th.trim()) ?? []) {
            const wanted = comparableAnswer(card.en, ex.strict);
            if (accepted.has(wanted) || seen.has(wanted)) continue;
            seen.add(wanted);
            problems.push({
              rule: NOTE_EXAMPLE_ACCEPT_RULE, file, id: ex.id, ...(NOTE_EXAMPLE_ACCEPT_PENDING.includes(ex.id) ? { severity: "warning" as const } : {}),
              message: `th "${ex.th}" is also the Thai of a grammar card example of this week (${card.id}: "${card.en}"), but that sentence is not in accept, so a learner who types what the card taught is marked wrong. Add "${card.en.replace(/[.!?]+$/, "")}" to accept (or change the Thai of one of the two).`,
            });
          }
        }
      }
    }
  }
  return problems;
}
