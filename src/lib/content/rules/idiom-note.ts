// Rules for the IDIOM BOX of phase 4 (CURRICULUM 7: "a small box of 2 idioms a week, not a separate week, not in the word bank"):
// a grammar_note with `structures: ["idiom"]` (schema.ts isIdiomNote). It is not a grammar card: no gate, no grammar day
// (new-words-per-day), no grammar-note-required, and it may stand anywhere in a non-pronunciation section (grammar-note.ts).
//  "idiom-note"       (ERROR)   the shape: structures is only ["idiom"]; a table of 2 cells per row, the Thai header and then
//                               1-2 rows [idiom in English (no Thai letter), Thai meaning]; one example per idiom, in table order,
//                               and each example uses its idiom (the first word may change form: break -> broke the ice; a
//                               possessive or object pronoun may follow the speaker: make up your mind -> made up my mind;
//                               someone / something stand for any one word). Structural, so a false positive is unlikely.
//  "idiom-note-count" (WARNING) at most 1 box a lesson and 2 a week (the owner may want a third in a review week).
// Taught words: the idiom's own words (and their -s / -es / -ed / -d / -ing forms) are allowed inside its box only
// (learner-text.ts glossedWords); every other word of the example must be taught.
import type { Problem } from "../loader";
import { IDIOM_STRUCTURE, isIdiomNote, type Exercise } from "../schema";
import type { RuleContext } from "./context";
import { tokenize } from "./lexicon";

export const IDIOM_NOTE_RULE = "idiom-note";
export const IDIOM_NOTE_COUNT_RULE = "idiom-note-count";
export const IDIOM_MAX_PER_NOTE = 2;
export const IDIOM_MAX_NOTES_PER_LESSON = 1;
export const IDIOM_MAX_NOTES_PER_WEEK = 2;

const THAI = /[฀-๿]/;
type Note = Extract<Exercise, { type: "grammar_note" }>;

/** The [idiom, Thai meaning] rows of a box (the table without its header). */
const idiomRows = (ex: Note): string[][] => (ex.table ?? []).slice(1);

/** The words of the idioms of a box, in order (empty for a grammar card). */
export function idiomWordsOf(ex: Exercise): string[] {
  return isIdiomNote(ex) ? idiomRows(ex).flatMap((row) => tokenize(row[0] ?? "")) : [];
}

/** The idiom's words and their regular forms (break -> breaks, breaking; ice -> ices): allowed inside the box. */
export function idiomWordForms(ex: Exercise): string[] {
  return idiomWordsOf(ex).flatMap((w) => [w, `${w}s`, `${w}es`, `${w}ed`, `${w}d`, `${w}ing`, `${w.replace(/e$/, "")}ing`]);
}

const POSSESSIVE = new Set(["my", "your", "his", "her", "its", "our", "their"]);
const OBJECT = new Set(["me", "you", "him", "her", "it", "us", "them"]);
const REFLEXIVE = new Set(["myself", "yourself", "himself", "herself", "itself", "ourselves", "yourselves", "themselves"]);
const PLACEHOLDER = new Set(["someone", "somebody", "something", "sb", "sth", "one", "one's"]);

/** Does idiom word `w` accept example word `t`? */
function sameWord(w: string, t: string): boolean {
  if (w === t || PLACEHOLDER.has(w)) return true;
  return [POSSESSIVE, OBJECT, REFLEXIVE].some((set) => set.has(w) && set.has(t));
}

/** Does `example` use `idiom`? The first idiom word may be any word (it changes form: break -> broke); the rest follow in order. */
export function usesIdiom(example: string, idiom: string): boolean {
  const [first, ...rest] = tokenize(idiom);
  const tokens = tokenize(example);
  if (first === undefined) return false;
  if (rest.length === 0) return tokens.some((t) => t === first || t.startsWith(first));
  for (let j = 0; j + rest.length < tokens.length; j++) {
    if (rest.every((w, k) => sameWord(w, tokens[j + 1 + k]))) return true;
  }
  return false;
}

export function checkIdiomNote(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, lesson } of ctx.lessons) {
    for (const section of lesson.sections) {
      for (const ex of section.exercises) {
        if (!isIdiomNote(ex)) continue;
        const add = (message: string) => problems.push({ rule: IDIOM_NOTE_RULE, file, id: ex.id, message });
        if (ex.structures.length !== 1) {
          add(`structures is ${JSON.stringify(ex.structures)}: an idiom box lists only ["${IDIOM_STRUCTURE}"]. Explain a grammar structure in its own grammar_note.`);
        }
        if (!ex.table) {
          add(`an idiom box needs a table: the Thai header (for example ["สำนวน", "ความหมาย"]) and one row [idiom, Thai meaning] for each of its 1-${IDIOM_MAX_PER_NOTE} idioms.`);
          continue;
        }
        const rows = idiomRows(ex);
        if (rows.length < 1 || rows.length > IDIOM_MAX_PER_NOTE) {
          add(`the table has ${rows.length} idiom row(s) after the header; an idiom box carries 1-${IDIOM_MAX_PER_NOTE} idioms (CURRICULUM 7: 2 a week). Put the others in another week's box.`);
          continue;
        }
        const badWidth = ex.table.findIndex((row) => row.length !== 2);
        if (badWidth >= 0) add(`table row ${badWidth + 1} has ${ex.table[badWidth].length} cell(s); every row of an idiom box has 2 cells: the idiom in English, then its meaning in Thai.`);
        rows.forEach((row, r) => {
          const [en, th] = row;
          if (en !== undefined && THAI.test(en)) add(`table row ${r + 2}: the first cell "${en}" is the idiom and must be English only (no Thai letter); put the meaning in the second cell.`);
          if (th !== undefined && !THAI.test(th)) add(`table row ${r + 2}: the second cell "${th}" is the meaning and must be written in Thai.`);
        });
        if (ex.examples.length !== rows.length) {
          add(`the box has ${rows.length} idiom(s) but ${ex.examples.length} example(s): write one example per idiom, in the order of the table.`);
          continue;
        }
        rows.forEach((row, i) => {
          const idiom = row[0];
          const example = ex.examples[i].en;
          if (idiom !== undefined && !usesIdiom(example, idiom)) {
            add(`examples[${i}] "${example}" does not use its idiom "${idiom}" (examples follow the table order, one per idiom). Use the idiom in the sentence; only its first word may change form (break the ice -> broke the ice).`);
          }
        });
      }
    }
  }
  return problems;
}

export function checkIdiomNoteCount(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const perWeek = new Map<number, number>();
  for (const { file, lesson } of ctx.lessons) {
    let inLesson = 0;
    for (const section of lesson.sections) {
      for (const ex of section.exercises) {
        if (!isIdiomNote(ex)) continue;
        const warn = (message: string) => problems.push({ rule: IDIOM_NOTE_COUNT_RULE, file, id: ex.id, severity: "warning", message });
        inLesson += 1;
        const week = (perWeek.get(lesson.week) ?? 0) + 1;
        perWeek.set(lesson.week, week);
        if (inLesson > IDIOM_MAX_NOTES_PER_LESSON) warn(`day ${lesson.day} already has an idiom box: one idiom box per lesson (a box holds up to ${IDIOM_MAX_PER_NOTE} idioms). Merge the boxes or move this one to another day of the week.`);
        else if (week > IDIOM_MAX_NOTES_PER_WEEK) warn(`week ${lesson.week} already has ${IDIOM_MAX_NOTES_PER_WEEK} idiom boxes (CURRICULUM 7: about 2 idioms a week). Move this box to another week or drop it.`);
      }
    }
  }
  return problems;
}

/** Rule "idiom-once" (ERROR, review PR 125): an idiom (the first table cell, lower case, spaces collapsed) is taught in one idiom box only, course-wide. */
export const IDIOM_ONCE_RULE = "idiom-once";
export function checkIdiomOnce(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const seen = new Map<string, string>();
  for (const { file, lesson } of [...ctx.lessons].sort((a, b) => a.lesson.day - b.lesson.day)) {
    for (const section of lesson.sections) {
      for (const ex of section.exercises) {
        if (!isIdiomNote(ex) || ex.type !== "grammar_note") continue;
        for (const row of (ex.table ?? []).slice(1)) {
          const key = (row[0] ?? "").toLowerCase().replace(/\s+/g, " ").trim();
          const first = seen.get(key);
          if (first) problems.push({ rule: IDIOM_ONCE_RULE, file, id: ex.id, message: `the idiom "${row[0]}" is already taught in ${first}: each idiom gets one idiom box in the course. Choose another idiom.` });
          else seen.set(key, ex.id);
        }
      }
    }
  }
  return problems;
}
