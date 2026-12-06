// Rules for the bonus word decks ("ชุดคำเสริม", content/vocab/oxford-3000-bonus/<level>.json; docs/CONTENT_SCHEMA.md).
//  "bonus-words"    (ERROR) the file is a1 / a2 / b1 / b2.json, every entry is Oxford list 3000 at the file's level,
//                           headword + part of speech appears once in the bank and the decks together (the same headword
//                           with ANOTHER part of speech is allowed: "address" verb next to the taught "address" noun, and
//                           then the id must be v-<word>-<pos>), the headword is not a listed `forms` value of a bank word
//                           (that word is already taught as a form), no `forms` value of a bonus entry is a bank headword
//                           (all case-insensitive), and no lesson or checkpoint lists or uses a bonus id (bonus words live
//                           outside the 365 lessons). The rule set lives in docs/CONTENT_SCHEMA.md "ชุดคำเสริม".
//  "bonus-examples" (ERROR) an example sentence uses only words a learner knows when the deck opens: every word taught by
//                           the deck's unlock day (BONUS_UNLOCK_AFTER_DAY: A1 60, A2 150, B1 270, B2 365), the entry's own
//                           headword and forms, and the words of the bonus decks of the same or a lower level. The
//                           always-allowed list (names, numbers...) applies as in taught-words.
// Bonus words are exempt from "must be introduced in a lesson". The other bank rules (gloss-no-headword, gloss-unique,
// word-blocklist, vocab-forms, ...) apply to them as to any bank entry.
import { BONUS_LEVELS, BONUS_UNLOCK_AFTER_DAY, bonusFileLevel, type BonusLevel } from "@/lib/bonus/config";
import type { Problem } from "../loader";
import type { Exercise, VocabItem } from "../schema";
import type { RuleContext } from "./context";
import { listedAlternatives, surfaceForms, tokenize } from "./lexicon";
import { firstDayOfForms, unknownTokens } from "./taught-words";

export const BONUS_WORDS_RULE = "bonus-words";
export const BONUS_EXAMPLES_RULE = "bonus-examples";
/** The values of an entry's `forms` (each part of a "/" list), lower-case; the markers `pattern` / `gradable` are not forms. */
const NOT_FORMS = new Set(["pattern", "gradable"]);
const formValues = (item: VocabItem): string[] =>
  Object.entries(item.forms ?? {}).filter(([k]) => !NOT_FORMS.has(k)).flatMap(([, v]) => v.split("/")).map((v) => v.trim().toLowerCase()).filter(Boolean);

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
/** headword + part of speech, case-insensitive: what must be unique across the bank and the decks. */
const wordPos = (item: VocabItem) => `${item.word.trim().toLowerCase()}\u0000${item.pos.trim().toLowerCase()}`;

export type BonusEntry = { id: string; item: VocabItem; file: string; level: BonusLevel | null };

/** The bonus entries, lowest deck first and in file order inside a deck (the order a learner meets them). */
export function bonusEntries(ctx: RuleContext): BonusEntry[] {
  const out: BonusEntry[] = [];
  for (const [id, { item, file }] of ctx.bonus) out.push({ id, item, file, level: bonusFileLevel(file) });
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
  const headPos = new Map<string, string>(); // headword + pos -> first id (the bank first, then the decks in order)
  const bankHeads = new Map<string, string[]>(); // a bank (non-bonus) headword -> its ids
  for (const [id, { item }] of ctx.bank) {
    if (bonusIds.has(id)) continue;
    if (!headPos.has(wordPos(item))) headPos.set(wordPos(item), id);
    const w = item.word.toLowerCase();
    bankHeads.set(w, [...(bankHeads.get(w) ?? []), id]);
  }
  const bankForms = new Map<string, string>(); // a listed form of a bank word -> that word's id
  // a form equal to its own headword (run: past participle run) is that headword, handled by headword + pos above
  for (const [id, { item }] of ctx.bank) if (!bonusIds.has(id)) for (const f of formValues(item)) if (f !== item.word.toLowerCase() && !bankForms.has(f)) bankForms.set(f, id);

  for (const { id, item, file, level } of bonus) {
    if (level === null) {
      if (!badFiles.has(file)) add(file, undefined, `a bonus deck file must be named after its level: ${BONUS_LEVELS.map((l) => l.toLowerCase()).join(", ")} (.json, one file per level)`);
      badFiles.add(file);
      continue;
    }
    if (item.oxford.list !== "3000") add(file, id, `list is ${item.oxford.list}; bonus decks hold Oxford 3000 words only (list "3000")`);
    if (item.oxford.level !== level) add(file, id, `level ${item.oxford.level} does not match the deck file ${level.toLowerCase()}.json`);
    const key = item.word.toLowerCase();
    const other = headPos.get(wordPos(item));
    if (other) {
      add(file, id, `"${item.word}" (${item.pos}) is already in the bank as ${other}: headword + part of speech may appear once in the bank and the decks. Remove it, or teach another part of speech of the word.`);
    } else headPos.set(wordPos(item), id);
    const sameHead = bankHeads.get(key);
    const posId = `v-${slug(item.word)}-${slug(item.pos)}`;
    if (sameHead && id !== posId) add(file, id, `the bank already has the headword "${item.word}" (${sameHead.join(", ")}): name this ${item.pos} ${posId} (v-<word>-<pos>) so the two entries cannot be confused.`);
    const asForm = bankForms.get(key);
    if (asForm) add(file, id, `headword "${item.word}" is a listed form of the bank word ${asForm}: the course already teaches it as a form of that word. Remove it, or pick another word.`);
    for (const f of formValues(item)) {
      const head = bankHeads.get(f)?.[0];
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

/** The tokens with every occurrence of the runs taken out (longest run first). */
function withoutRuns(tokens: string[], runs: readonly string[][]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tokens.length; ) {
    const run = runs.find((r) => r.every((t, k) => tokens[i + k] === t));
    if (run) i += run.length;
    else out.push(tokens[i++]);
  }
  return out;
}

// An amount of money: digits or a number word right before a currency word, a currency symbol before digits, or
// "a dollar / a pound" (a coin, "a penny", is not a price).
const NUMBER_WORD = "(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion)";
const CURRENCY = "(?:baht|thb|usd|dollars?|pounds?|euros?|pence|penn(?:y|ies)|cents?|yen)";
const PRICE = new RegExp(`(?:\\d[\\d,.]*|\\b${NUMBER_WORD})\\s+${CURRENCY}\\b|\\ban?\\s+(?:baht|dollar|pound|euro)\\b|\\b(?:baht|thb|usd)\\s?\\d|[$£€฿]\\s?\\d|\\b\\d+p\\b`, "i");

export function checkBonusExamples(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const firstDay = firstDayOfForms(ctx);
  const bonus = bonusEntries(ctx).filter((b) => b.level !== null);
  // forms readable at each deck level: the bonus words of that level and below. A shape the sentence tokenizer cuts into
  // several tokens (cannot -> can not, T-shirt -> t shirt) counts only as that whole run of tokens, never token by token.
  const upTo = new Map<BonusLevel, { singles: Set<string>; runs: string[][] }>();
  for (const level of BONUS_LEVELS) {
    const rank = BONUS_LEVELS.indexOf(level);
    const singles = new Set<string>();
    const runs: string[][] = [];
    for (const b of bonus) {
      if (BONUS_LEVELS.indexOf(b.level!) > rank) continue;
      for (const shape of new Set([b.item.word.toLowerCase(), ...listedAlternatives(b.item), ...surfaceForms(b.item)])) {
        const toks = tokenize(shape);
        if (toks.length === 1) singles.add(toks[0]);
        else if (toks.length > 1 && !/\s/.test(shape)) runs.push(toks); // a spaced headword (next to) is read word by word, as in the course
        if (!/\s/.test(shape)) singles.add(shape);
      }
    }
    runs.sort((a, b) => b.length - a.length);
    upTo.set(level, { singles, runs });
  }
  for (const { id, item, file, level } of bonus) {
    const { singles: extra, runs } = upTo.get(level!)!;
    item.examples.forEach((ex, i) => {
      if (PRICE.test(ex.en)) {
        problems.push({
          rule: BONUS_EXAMPLES_RULE, file, id,
          message: `examples[${i}] "${ex.en}" gives a price (an amount of money): the course uses no real prices (docs/CAST.md). Say cheap / expensive, or use another sentence.`,
        });
      }
      const day = BONUS_UNLOCK_AFTER_DAY[level!];
      const bad = unknownTokens(withoutRuns(tokenize(ex.en), runs), day, firstDay, extra);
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
