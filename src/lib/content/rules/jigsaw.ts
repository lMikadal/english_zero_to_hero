// Rules "jigsaw" and "jigsaw-lesson" (docs/CONTENT_SCHEMA.md "ภาพจิ๊กซอว์"): the word-picture collection as a whole, and each
// picture's word against the lesson it says teaches it. File-level checks (name, schema, n and word = name) are in the loader.
import { collectionProblems } from "../jigsaw-collection";
import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const JIGSAW_RULE = "jigsaw";
export const JIGSAW_LESSON_RULE = "jigsaw-lesson";

/** n unique and 1..N with no gap, one picture per word, fromDay never going down with n. */
export function checkJigsawCollection(ctx: RuleContext): Problem[] {
  if (ctx.pictures.length === 0) return [];
  return collectionProblems(ctx.pictures).map((p) => ({ ...p, rule: JIGSAW_RULE }));
}

/**
 * The lesson of `fromDay` exists and lists the word among its NEW words (`vocab`, compared with the bank's headword in lower
 * case), so the learner has met the word before the picture can be current. The message names the day that does teach it.
 */
export function checkJigsawLessons(ctx: RuleContext): Problem[] {
  const out: Problem[] = [];
  const lessonOf = new Map(ctx.lessons.map((l) => [l.lesson.day, l.lesson]));
  const wordOf = (id: string) => ctx.bank.get(id)?.item.word.toLowerCase();
  for (const { file, picture } of ctx.pictures) {
    const lesson = lessonOf.get(picture.fromDay);
    if (!lesson) {
      out.push({ file, rule: JIGSAW_LESSON_RULE, message: `fromDay ${picture.fromDay}: there is no lesson for that day` });
      continue;
    }
    if (lesson.vocab.some((id) => wordOf(id) === picture.word)) continue;
    const teaching = ctx.lessons.find((l) => l.lesson.vocab.some((id) => wordOf(id) === picture.word));
    const where = teaching ? `it is taught on day ${teaching.lesson.day}` : "no lesson teaches it as a new word";
    out.push({ file, rule: JIGSAW_LESSON_RULE, message: `"${picture.word}" is not a new word of day ${picture.fromDay} (its vocab list); ${where}` });
  }
  return out;
}
