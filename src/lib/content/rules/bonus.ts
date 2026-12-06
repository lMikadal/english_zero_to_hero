// Rules for the bonus word decks ("ชุดคำเสริม", content/vocab/oxford-3000-bonus/<level>.json; docs/CONTENT_SCHEMA.md).
//  "bonus-words"    (ERROR) the file is a1 / a2 / b1 / b2.json, every entry is Oxford list 3000 at the file's level, the
//                           headword is not a headword anywhere else in the bank (any pos: a bonus word never repeats a
//                           taught word) nor a listed `forms` value of a bank word, no `forms` value of a bonus entry is a
//                           bank headword (all case-insensitive), and no lesson or checkpoint lists or uses a bonus id
//                           (bonus words live outside the 365 lessons).
//  "bonus-examples" (ERROR) an example sentence uses only words a learner knows when the deck opens: every word taught by
//                           the deck's unlock day (BONUS_UNLOCK_AFTER_DAY: A1 60, A2 150, B1 270, B2 365), the entry's own
//                           headword and forms, and the words of the bonus decks of the same or a lower level. The
//                           always-allowed list (names, numbers...) applies as in taught-words.
// Bonus words are exempt from "must be introduced in a lesson". The other bank rules (gloss-no-headword, gloss-unique,
// word-blocklist, vocab-forms, ...) apply to them as to any bank entry.
import { BONUS_LEVELS, BONUS_UNLOCK_AFTER_DAY, bonusFileLevel, isBonusFile, type BonusLevel } from "@/lib/bonus/config";
import type { Problem } from "../loader";
import type { Exercise, VocabItem } from "../schema";
import type { RuleContext } from "./context";
import { surfaceForms } from "./lexicon";
import { firstDayOfForms, unknown } from "./taught-words";

export const BONUS_WORDS_RULE = "bonus-words";
export const BONUS_EXAMPLES_RULE = "bonus-examples";
/** The values of an entry's `forms` (each part of a "/" list), lower-case; the markers `pattern` / `gradable` are not forms. */
const NOT_FORMS = new Set(["pattern", "gradable"]);
const formValues = (item: VocabItem): string[] =>
  Object.entries(item.forms ?? {}).filter(([k]) => !NOT_FORMS.has(k)).flatMap(([, v]) => v.split("/")).map((v) => v.trim().toLowerCase()).filter(Boolean);

export type BonusEntry = { id: string; item: VocabItem; file: string; level: BonusLevel | null };

/** The bonus entries, lowest deck first and in file order inside a deck (the order a learner meets them). */
export function bonusEntries(ctx: RuleContext): BonusEntry[] {
  const out: BonusEntry[] = [];
  for (const [id, { item, file }] of ctx.bank) if (isBonusFile(file)) out.push({ id, item, file, level: bonusFileLevel(file) });
  const rank = (l: BonusLevel | null) => (l === null ? BONUS_LEVELS.length : BONUS_LEVELS.indexOf(l));
  return out.map((e, i) => ({ e, i })).sort((a, b) => rank(a.e.level) - rank(b.e.level) || a.i - b.i).map(({ e }) => e);
}

function vocabRefs(ex: Exercise): string[] {
  switch (ex.type) {
    case "vocab_match": return ex.pairs.map((p) => p.vocabId);
    case "spell_word":
    case "use_in_sentence": return [ex.vocabId];
    default: return [];
  }
}

export function checkBonusWords(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const add = (file: string, id: string | undefined, message: string) => problems.push({ rule: BONUS_WORDS_RULE, file, id, message });
  const bonus = bonusEntries(ctx);
  const bonusIds = new Set(bonus.map((b) => b.id));

  const badFiles = new Set<string>();
  const headwords = new Map<string, string>(); // lower-case headword -> first id (the bank first, then the decks in order)
  for (const [id, { item }] of ctx.bank) if (!bonusIds.has(id) && !headwords.has(item.word.toLowerCase())) headwords.set(item.word.toLowerCase(), id);
  const bankHeads = new Map(headwords); // bank (non-bonus) headwords only
  const bankForms = new Map<string, string>(); // a listed form of a bank word -> that word's id
  for (const [id, { item }] of ctx.bank) if (!bonusIds.has(id)) for (const f of formValues(item)) if (!bankForms.has(f)) bankForms.set(f, id);

  for (const { id, item, file, level } of bonus) {
    if (level === null) {
      if (!badFiles.has(file)) add(file, undefined, `a bonus deck file must be named after its level: ${BONUS_LEVELS.map((l) => l.toLowerCase()).join(", ")} (.json, one file per level)`);
      badFiles.add(file);
      continue;
    }
    if (item.oxford.list !== "3000") add(file, id, `list is ${item.oxford.list}; bonus decks hold Oxford 3000 words only (list "3000")`);
    if (item.oxford.level !== level) add(file, id, `level ${item.oxford.level} does not match the deck file ${level.toLowerCase()}.json`);
    const key = item.word.toLowerCase();
    const other = headwords.get(key);
    if (other) {
      add(file, id, `headword "${item.word}" is already in the bank as ${other}: a bonus word must be a word the course does not teach (and appears once in all the decks). Remove it, or pick another word.`);
    } else headwords.set(key, id);
    const asForm = bankForms.get(key);
    if (asForm) add(file, id, `headword "${item.word}" is a listed form of the bank word ${asForm}: the course already teaches it as a form of that word. Remove it, or pick another word.`);
    for (const f of formValues(item)) {
      const head = bankHeads.get(f);
      if (head) add(file, id, `forms value "${f}" is the headword of the bank word ${head}: a bonus entry cannot claim a word the course teaches. Fix the form.`);
    }
  }

  for (const { file, lesson } of ctx.lessons) {
    lesson.vocab.forEach((id, i) => {
      if (bonusIds.has(id)) add(file, undefined, `vocab[${i}]: ${id} is a bonus word (content/vocab/oxford-3000-bonus/): lessons cannot teach it. Move the entry to content/vocab/oxford-3000/<level>.json first.`);
    });
  }
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        for (const v of vocabRefs(ex)) if (bonusIds.has(v)) add(file, ex.id, `${v} is a bonus word: lessons and checkpoints may only use words the course teaches`);
      }
    }
  }
  return problems;
}

export function checkBonusExamples(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const firstDay = firstDayOfForms(ctx);
  const bonus = bonusEntries(ctx).filter((b) => b.level !== null);
  // forms readable at each deck level: the bonus words of that level and below
  const upTo = new Map<BonusLevel, Set<string>>();
  for (const level of BONUS_LEVELS) {
    const rank = BONUS_LEVELS.indexOf(level);
    const forms = new Set<string>();
    for (const b of bonus) if (BONUS_LEVELS.indexOf(b.level!) <= rank) for (const f of surfaceForms(b.item)) forms.add(f);
    upTo.set(level, forms);
  }
  for (const { id, item, file, level } of bonus) {
    const extra = upTo.get(level!)!;
    item.examples.forEach((ex, i) => {
      const day = BONUS_UNLOCK_AFTER_DAY[level!];
      const bad = unknown(ex.en, day, firstDay, extra);
      if (bad.length) {
        problems.push({
          rule: BONUS_EXAMPLES_RULE, file, id,
          message: `examples[${i}] "${ex.en}" uses words that are neither taught by day ${BONUS_UNLOCK_AFTER_DAY[level!]} (when the ${level} deck opens) nor a bonus word of level ${level} or lower: ${bad.map((w) => `"${w}"`).join(", ")}. Rewrite the sentence with known words (a form like a plural or past tense must be listed in the entry's \`forms\`).`,
        });
      }
    });
  }
  return problems;
}
