// Rule "spell-word": which words can be a `spell_word` item, and how many a lesson may hold.
// (That the word exists in the bank and is taught in this lesson or earlier is checked by checkContent in validate.ts; the bank
// schema already requires IPA for both accents, and the audio is the headword itself.)
//  - error: a headword with a capital letter (Monday, Thailand, I). Grading ignores case, so "monday" would be marked right
//    and the capital that matters could never be checked.
//  - error: a headword with anything but letters and single spaces (o'clock, T-shirt, a.m.): punctuation cannot be heard.
//    Two-word entries ARE allowed (ice cream, post office): the space is part of the spelling and spaces are normalised.
//  - error: fewer than 3 letters: the no-voice hint shows the first letter and the length, which would leave nothing to spell.
//  - error: the same word twice in one lesson.
//  - warning: more than SPELL_WORD_MAX_PER_LESSON items in one lesson (an authoring guard, to be tuned with the writer).
import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const SPELL_WORD_RULE = "spell-word";
export const SPELL_WORD_MAX_PER_LESSON = 3;
export const SPELL_WORD_MIN_LETTERS = 3;

export function checkSpellWord(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, lesson } of ctx.lessons) {
    const items = lesson.sections.flatMap((s) => s.exercises).filter((e) => e.type === "spell_word");
    const seen = new Set<string>();
    for (const ex of items) {
      const error = (message: string) => problems.push({ rule: SPELL_WORD_RULE, file, id: ex.id, message });
      if (seen.has(ex.vocabId)) error(`${ex.vocabId} is spelled twice in this lesson: one spell_word item per word.`);
      seen.add(ex.vocabId);
      const word = ctx.bank.get(ex.vocabId)?.item.word;
      if (word === undefined) continue; // reported by the reference check
      if (/[A-Z]/.test(word)) error(`"${word}" has a capital letter: spell_word ignores case, so the capital could not be checked. Choose a word written in lower case.`);
      else if (!/^[a-z]+( [a-z]+)*$/.test(word)) error(`"${word}" has something other than letters and single spaces: only letters can be spelled from sound.`);
      else if (word.replace(/ /g, "").length < SPELL_WORD_MIN_LETTERS) error(`"${word}" has fewer than ${SPELL_WORD_MIN_LETTERS} letters: with the hint (first letter and length) nothing is left to spell.`);
    }
    if (items.length > SPELL_WORD_MAX_PER_LESSON) {
      problems.push({ rule: SPELL_WORD_RULE, severity: "warning", file, message: `${items.length} spell_word items in one lesson (more than ${SPELL_WORD_MAX_PER_LESSON}): spelling drills crowd out the rest of the lesson.` });
    }
  }
  return problems;
}
