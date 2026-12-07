// Cross-file content rules (docs/VOCABULARY.md section 6, docs/TESTING.md). Pure: no file IO except validateContentDir.
import path from "node:path";
import { isBonusFile } from "@/lib/bonus/config";
import { readContent, formatProblem, type ContentData, type Problem } from "./loader";
import { checkContentRules } from "./rules";
import { CEFR_LEVELS, type CefrLevel, type Exercise, type VocabItem } from "./schema";

export { formatProblem };
export type { ContentData, LoadedLesson, LoadedVocab, Problem } from "./loader";

/**
 * `words` / `notIntroduced` count the course bank only; `bonus` = words of the bonus decks (exempt from being introduced in a lesson).
 * aboveLevel: new words above their lesson's cefr, keyed "<word level> in <lesson cefr>" (rule 6.3, reported only).
 */
export type Summary = { lessons: number; words: number; introduced: number; notIntroduced: number; bonus: number; aboveLevel: Record<string, number> };

const rank = (l: CefrLevel) => CEFR_LEVELS.indexOf(l);

/** A preA1 lesson may introduce A1 words: phase 1 teaches the commonest A1 words to pre-A1 learners. */
export function levelAllowed(wordLevel: VocabItem["oxford"]["level"], lessonCefr: CefrLevel): boolean {
  if (lessonCefr === "preA1") return wordLevel === "A1";
  return rank(wordLevel) <= rank(lessonCefr);
}

function vocabRefs(ex: Exercise): string[] {
  switch (ex.type) {
    case "vocab_match": return ex.pairs.map((p) => p.vocabId);
    case "spell_word":
    case "use_in_sentence": return [ex.vocabId];
    default: return [];
  }
}

const MAX_NEW_WORDS = 12;
const key = (s: string) => s.trim().toLowerCase();
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

function duplicates(xs: string[]): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const x of xs.map(key)) (seen.has(x) ? dup : seen).add(x);
  return [...dup];
}

function choiceProblems(choices: string[], where: string): string[] {
  return duplicates(choices).map((c) => `${where}duplicate choice "${c}" (compared trimmed, case-insensitive)`);
}

function answerProblems(ex: Exercise): string[] {
  switch (ex.type) {
    case "listen_choose":
      return [
        ...(ex.answer < ex.choices.length ? [] : [`answer ${ex.answer} is not an index into choices (0-${ex.choices.length - 1})`]),
        ...choiceProblems(ex.choices, ""),
      ];
    case "read_passage":
      return ex.questions.flatMap((q, i) => [
        ...(q.answer < q.choices.length ? [] : [`questions[${i}].answer ${q.answer} is not an index into choices (0-${q.choices.length - 1})`]),
        ...choiceProblems(q.choices, `questions[${i}]: `),
      ]);
    case "minimal_pair":
      return ex.pairs.flatMap((p, i) => (key(p.a) === key(p.b) ? [`pairs[${i}]: a and b are the same word ("${p.a}")`] : []));
    case "vocab_match":
      return duplicates(ex.pairs.map((p) => p.vocabId)).map((v) => `duplicate vocabId ${v} in pairs`);
    case "arrange_words": {
      const out: string[] = [];
      if (ex.answer !== ex.answer.split(/\s+/).join(" ")) out.push("answer must be single-spaced (one plain space between words)");
      const norm = (xs: string[]) => [...xs].sort().join("\u0000");
      const got = ex.answer.split(/\s+/).filter(Boolean);
      const tiles = ex.words.flatMap((w) => w.split(/\s+/).filter(Boolean));
      if (norm(got) !== norm(tiles)) out.push(`answer "${ex.answer}" does not use exactly the given words [${ex.words.join(", ")}]`);
      // alternatives: same tiles, compared case-insensitively (the tile case follows the answer, e.g. "Is this" vs tile "This")
      const lower = (xs: string[]) => norm(xs.map((x) => x.toLowerCase()));
      for (const alt of ex.accept ?? []) {
        if (alt !== alt.split(/\s+/).join(" ")) out.push(`accept "${alt}" must be single-spaced`);
        else if (lower(alt.split(" ")) !== lower(tiles)) out.push(`accept "${alt}" does not use exactly the given words [${ex.words.join(", ")}]`);
      }
      return out;
    }
    case "fill_blank": {
      const runs = ex.text.match(/_+/g) ?? [];
      const bad = runs.filter((r) => r.length !== 3);
      if (bad.length) return [`a blank is exactly three underscores (___); found "${bad[0]}"`];
      const blanks = (ex.text.match(/(?<!_)___(?!_)/g) ?? []).length;
      return blanks === ex.answer.length ? [] : [`text has ${blanks} blank(s) (___) but answer has ${ex.answer.length} item(s)`];
    }
    default: return [];
  }
}

const expectedPhase = (day: number) => (day <= 60 ? 1 : day <= 150 ? 2 : day <= 270 ? 3 : 4);

/** Bank folders whose files are named by level: oxford-3000/<level>.json holds list 3000, outside-oxford/<level>.json list none. */
const LEVEL_FOLDERS = { "oxford-3000": "3000", "outside-oxford": "none" } as const;

function bankFileProblem(file: string, item: VocabItem): string | undefined {
  const m = /(oxford-3000|outside-oxford)\/([^/]+)\.json$/.exec(file);
  if (m) {
    const folder = m[1] as keyof typeof LEVEL_FOLDERS;
    if (item.oxford.list !== LEVEL_FOLDERS[folder]) return `list is ${item.oxford.list} but the file is under ${folder}/`;
    if (item.oxford.level.toLowerCase() !== m[2]) return `level ${item.oxford.level} does not match file name ${m[2]}.json`;
  } else if (/oxford-5000\//.test(file) && item.oxford.list !== "5000") {
    return `list is ${item.oxford.list} but the file is under oxford-5000/`;
  }
  return undefined;
}

export function checkContent(data: ContentData): Problem[] {
  /** Days 148-150 close phase 2 (outline docs/CURRICULUM.md week 22; days 151-154 of the same calendar week already belong to phase 3), days 267-270 close phase 3 (week 39) and days 358-364 close phase 4 (week 52: review days that may still teach a few words, CURRICULUM 7.3; day 365 is the final challenge and teaches none). */
  const CLOSING_DAYS: readonly (readonly [number, number])[] = [[148, 150], [267, 270], [358, 364]];
  const problems: Problem[] = [];
  const add = (file: string, message: string, id?: string) => problems.push({ file, id, message });
  const failed = new Set(data.failedVocabIds ?? []);

  // vocab bank
  const bank = new Map<string, { item: VocabItem; file: string }>();
  const byWordPos = new Map<string, string>();
  for (const { file, items } of data.vocab) {
    for (const item of items) {
      const prev = bank.get(item.id);
      if (prev) add(file, `duplicate vocab id ${item.id} (also in ${prev.file})`, item.id);
      else bank.set(item.id, { item, file });
      const wp = `${key(item.word)}\u0000${key(item.pos)}`;
      const other = byWordPos.get(wp);
      if (other && other !== item.id) add(file, `same word and pos as ${other} ("${item.word}", ${item.pos}); each word+pos may appear once in the bank`, item.id);
      else byWordPos.set(wp, item.id);
      const base = `v-${slug(item.word)}`;
      if (item.id !== base && item.id !== `${base}-${slug(item.pos)}`) {
        add(file, `id does not match word "${item.word}" (expected ${base} or ${base}-${slug(item.pos)})`, item.id);
      }
      const fileProblem = bankFileProblem(file, item);
      if (fileProblem) add(file, fileProblem, item.id);
      for (const t of duplicates(item.topics)) add(file, `duplicate topic "${t}"`, item.id);
    }
  }

  const exerciseIds = new Map<string, string>();
  const introducedIn = new Map<string, string>();
  const lessons = [...data.lessons].sort((a, b) => a.lesson.day - b.lesson.day);
  for (const { file, lesson } of lessons) {
    let dayOk = true;
    const m = /^day-(\d{3})\.json$/.exec(path.posix.basename(file));
    if (!m) add(file, "lesson file must be named day-XXX.json");
    else if (Number(m[1]) !== lesson.day) {
      add(file, `lesson day ${lesson.day} does not match file name day-${m[1]}.json`);
      dayOk = false;
    }
    if (lesson.week !== Math.ceil(lesson.day / 7)) add(file, `week ${lesson.week} is wrong for day ${lesson.day} (expected ${Math.ceil(lesson.day / 7)})`);
    if (lesson.phase !== expectedPhase(lesson.day)) add(file, `phase ${lesson.phase} is wrong for day ${lesson.day} (expected ${expectedPhase(lesson.day)})`);
    // phase 4 opens oxford-3000/b1.json and its lessons are B1 (docs/CURRICULUM.md 7.5 item 1); earlier phases keep the levels they were written with
    if (expectedPhase(lesson.day) === 4 && lesson.cefr !== "B1") add(file, `cefr ${lesson.cefr} is wrong for day ${lesson.day} (phase 4 lessons are B1: docs/CURRICULUM.md 7.5 item 1)`);
    // the closing days of phase 2 (148-150), phase 3 (267-270) and phase 4 (358-364) have no teaching day: their review and challenge days may teach a few new words (word-exposure and week-recycle still apply)
    const closingWeek = CLOSING_DAYS.some(([from, to]) => lesson.day >= from && lesson.day <= to);
    if (lesson.vocab.length > 0 && lesson.type !== "lesson" && !closingWeek) add(file, `new vocab is allowed only on "lesson" days, but type is "${lesson.type}"`);
    if (lesson.vocab.length > MAX_NEW_WORDS) add(file, `${lesson.vocab.length} new words; at most ${MAX_NEW_WORDS} per lesson`);

    const requireVocab = (id: string, where?: string, path = "") => {
      if (!bank.has(id)) {
        if (!failed.has(id)) add(file, `${path}${id} is not in the vocab bank`, where);
      } else if (!introducedIn.has(id)) {
        add(file, `${path}${id} is not introduced (listed in vocab) in this lesson or an earlier day`, where);
      }
    };

    const here = new Set<string>();
    lesson.vocab.forEach((id, i) => {
      const at = `vocab[${i}]: `;
      if (here.has(id)) {
        add(file, `${at}${id} listed twice in vocab`);
        return;
      }
      here.add(id);
      const prev = introducedIn.get(id);
      if (prev) add(file, `${at}${id} is already introduced as new in ${prev}`);
      else introducedIn.set(id, file);
      const entry = bank.get(id);
      if (!entry && !failed.has(id)) add(file, `${at}${id} is not in the vocab bank`);
      // rule 6.3 (word level <= lesson cefr) is counted in summarize(), not an error: owner decision 2026-12-06
    });

    for (const section of lesson.sections) {
      for (const ex of section.exercises) {
        const prev = exerciseIds.get(ex.id);
        if (prev) add(file, `duplicate exercise id ${ex.id} (also in ${prev})`, ex.id);
        else exerciseIds.set(ex.id, file);
        if (ex.id.startsWith("c")) add(file, `lesson exercise ids must start with d${String(lesson.day).padStart(3, "0")}- (cXXX ids are for checkpoint files)`, ex.id);
        const day = /^d(\d{3})-/.exec(ex.id);
        if (dayOk && day && Number(day[1]) !== lesson.day) {
          add(file, `exercise id day ${Number(day[1])} does not match lesson day ${lesson.day}`, ex.id);
        }
        for (const v of vocabRefs(ex)) requireVocab(v, ex.id);
        for (const msg of answerProblems(ex)) add(file, msg, ex.id);
      }
    }
  }

  // checkpoints (content/checkpoints/): ids share one repo-wide map with the lessons; the checkpoint-specific rules are rules/checkpoint.ts
  for (const { file, checkpoint } of data.checkpoints ?? []) {
    for (const section of checkpoint.sections) {
      for (const ex of section.exercises) {
        const prev = exerciseIds.get(ex.id);
        if (prev) add(file, `duplicate exercise id ${ex.id} (also in ${prev})`, ex.id);
        else exerciseIds.set(ex.id, file);
        for (const v of vocabRefs(ex)) if (!bank.has(v) && !failed.has(v)) add(file, `${v} is not in the vocab bank`, ex.id);
        for (const msg of answerProblems(ex)) add(file, msg, ex.id);
      }
    }
  }

  // sound drill files (content/drills/): the same repo-wide id map and answer checks; the drill rules are rules/phoneme-drill.ts
  for (const { file, drill } of data.drills ?? []) {
    for (const ex of drill.exercises) {
      const prev = exerciseIds.get(ex.id);
      if (prev) add(file, `duplicate exercise id ${ex.id} (also in ${prev})`, ex.id);
      else exerciseIds.set(ex.id, file);
      for (const msg of answerProblems(ex)) add(file, msg, ex.id);
    }
  }
  return problems;
}

export function summarize(data: ContentData): Summary {
  const words = new Set(data.vocab.filter((v) => !isBonusFile(v.file)).flatMap((v) => v.items.map((i) => i.id)));
  const bonus = new Set(data.vocab.filter((v) => isBonusFile(v.file)).flatMap((v) => v.items.map((i) => i.id)));
  const introduced = new Set(data.lessons.flatMap((l) => l.lesson.vocab).filter((id) => words.has(id)));
  // Rule 6.3, reported only (owner decision 2026-12-06): the bank has the REAL Oxford levels, the lessons were levelled
  // with levels from memory, and Oxford's level is an average difficulty, not a teaching order.
  const levelOf = new Map(data.vocab.flatMap((v) => v.items.map((i) => [i.id, i.oxford.level] as const)));
  const aboveLevel: Record<string, number> = {};
  for (const { lesson } of data.lessons) {
    for (const id of new Set(lesson.vocab)) {
      const level = levelOf.get(id);
      if (level && !levelAllowed(level, lesson.cefr)) aboveLevel[`${level} in ${lesson.cefr}`] = (aboveLevel[`${level} in ${lesson.cefr}`] ?? 0) + 1;
    }
  }
  return { lessons: data.lessons.length, words: words.size, introduced: introduced.size, notIntroduced: words.size - introduced.size, bonus: bonus.size, aboveLevel };
}

export function formatSummary(s: Summary): string {
  const pct = s.words ? Math.round((s.introduced / s.words) * 100) : 0;
  const line = `lessons: ${s.lessons} | vocab bank: ${s.words} words | introduced: ${s.introduced} (${pct}%) | not yet in any lesson: ${s.notIntroduced}${s.bonus ? ` | bonus decks: ${s.bonus} words` : ""}`;
  const pairs = Object.entries(s.aboveLevel).sort(([a], [b]) => (a < b ? -1 : 1));
  const total = pairs.reduce((n, [, c]) => n + c, 0);
  return total === 0 ? line : `${line} | new words above the lesson's level (Oxford, reported only): ${total} (${pairs.map(([k, c]) => `${k}: ${c}`).join(", ")})`;
}

export function validateContentDir(root: string): { problems: Problem[]; summary: Summary } {
  const { problems: fileProblems, ...data } = readContent(root);
  return { problems: [...fileProblems, ...checkContent(data), ...checkContentRules(data)], summary: summarize(data) };
}
