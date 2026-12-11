// Server-only content access for route handlers and server components (reads files from content/).
// Do not import this from client components; client-safe code gets content through props.
// Deliberately does not use loadVocabBank/loadAllLessons: those re-validate every content file and throw if
// any one is bad. Here a bad lesson only affects that lesson, and a bad vocab entry is skipped.
import fs from "node:fs";
import path from "node:path";
import type { VocabLookup } from "@/components/exercises/types";
import { acceptedSpellings } from "@/lib/answers/spell-word";
import { BONUS_DIR, BONUS_LEVELS } from "@/lib/bonus/config";
import type { BonusDeck } from "@/lib/bonus/decks";
import { ContentError, loadCheckpoint, loadLesson, loadPhonemeDrill, readPictureFile, type LoadedPicture, type Problem } from "./loader";
import { collectionProblems } from "./jigsaw-collection";
import type { JigsawPicture } from "./jigsaw-schema";
import { isCheckpointDay, type Checkpoint } from "./checkpoint-schema";
import { PHONEME_DRILL_CODE_PATTERN, vocabItemSchema, type Lesson, type PhonemeDrill, type VocabItem } from "./schema";

const defaultRoot = () => path.resolve(process.cwd(), "content");
const cached = () => process.env.NODE_ENV === "production";

const lessons = new Map<string, Lesson | null>();
const vocabIndexes = new Map<string, Map<string, VocabItem>>();

/** The lesson for `day`, or null when the day is out of range or has no file. An invalid file throws. */
export function getLesson(day: number, root = defaultRoot()): Lesson | null {
  if (!Number.isInteger(day) || day < 1 || day > 365) return null;
  const key = `${root}\0${day}`;
  if (cached() && lessons.has(key)) return lessons.get(key)!;
  const file = path.join(root, "lessons", `day-${String(day).padStart(3, "0")}.json`);
  const lesson = fs.existsSync(file) ? loadLesson(day, root) : null; // an invalid file throws; a missing one is null
  if (cached()) lessons.set(key, lesson);
  return lesson;
}

const checkpoints = new Map<string, Checkpoint | null>();

/** The checkpoint taken after `afterDay`, or null when it is not a checkpoint day or has no file. An invalid file throws. */
export function getCheckpoint(afterDay: number, root = defaultRoot()): Checkpoint | null {
  if (!isCheckpointDay(afterDay)) return null;
  const key = `${root}\0${afterDay}`;
  if (cached() && checkpoints.has(key)) return checkpoints.get(key)!;
  const file = path.join(root, "checkpoints", `checkpoint-${String(afterDay).padStart(3, "0")}.json`);
  const checkpoint = fs.existsSync(file) ? loadCheckpoint(afterDay, root) : null; // an invalid file throws; a missing one is null
  if (cached()) checkpoints.set(key, checkpoint);
  return checkpoint;
}

const phonemeDrills = new Map<string, PhonemeDrill | null>();
const phonemeDrillFailures = new Map<string, { error: unknown; until: number }>();
/**
 * How long (production) a drill file that failed to load is not read again. Pages read the file several times per request
 * (each weak point, /weak-points and /practice): a broken file must not be re-read and re-parsed each time, but a failure
 * caught mid-deploy (a half-written file, an I/O error) must not stay forever either: POST /api/attempts answers 503 while it
 * lasts (the offline queue retries), so a short expiry turns a transient error back into a normal read within a minute.
 */
export const PHONEME_DRILL_FAILURE_TTL_MS = 60_000;

/** The sound drill file of phoneme `code` (content/drills/phoneme-<code>.json), or null when there is none. An invalid file throws. */
export function getPhonemeDrill(code: string, root = defaultRoot()): PhonemeDrill | null {
  if (!PHONEME_DRILL_CODE_PATTERN.test(code)) return null;
  const key = `${root}\0${code}`;
  if (cached() && phonemeDrills.has(key)) return phonemeDrills.get(key)!;
  const failed = cached() ? phonemeDrillFailures.get(key) : undefined;
  if (failed && Date.now() < failed.until) throw failed.error;
  const file = path.join(root, "drills", `phoneme-${code}.json`);
  try {
    const drill = fs.existsSync(file) ? loadPhonemeDrill(code, root) : null; // an invalid file throws; a missing one is null
    if (cached()) {
      phonemeDrills.set(key, drill);
      phonemeDrillFailures.delete(key);
    }
    return drill;
  } catch (error) {
    console.error(`[content] the sound drill file for "${code}" failed to load:`, error); // once per expiry in production
    if (cached()) phonemeDrillFailures.set(key, { error, until: Date.now() + PHONEME_DRILL_FAILURE_TTL_MS });
    throw error;
  }
}

function readVocabIndex(root: string): Map<string, VocabItem> {
  const index = new Map<string, VocabItem>();
  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(/*turbopackIgnore: true*/ dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) walk(abs);
      else if (e.isFile() && e.name.endsWith(".json")) {
        let raw: unknown;
        try {
          raw = JSON.parse(fs.readFileSync(abs, "utf8").replace(/^﻿/, ""));
        } catch {
          continue;
        }
        if (!Array.isArray(raw)) continue;
        for (const entry of raw) {
          const r = vocabItemSchema.safeParse(entry);
          if (r.success) index.set(r.data.id, r.data);
        }
      }
    }
  };
  walk(path.join(root, "vocab"));
  return index;
}

function vocabIndex(root: string): Map<string, VocabItem> {
  let index = cached() ? vocabIndexes.get(root) : undefined;
  if (!index) {
    index = readVocabIndex(root);
    if (cached()) vocabIndexes.set(root, index);
  }
  return index;
}

/** word, Thai meaning, IPA and accepted spellings for the given vocab ids. Unknown ids are left out. */
export function getVocabLookup(ids: readonly string[], root = defaultRoot()): VocabLookup {
  const index = vocabIndex(root);
  const out: VocabLookup = {};
  for (const id of ids) {
    const v = index.get(id);
    if (v) {
      out[id] = {
        word: v.word, th: v.th, ipa: { us: v.ipa.us, uk: v.ipa.uk }, spellings: acceptedSpellings(v),
        pos: v.pos, forms: { ...(v.forms ?? {}) }, examples: v.examples.slice(0, 2).map((e) => ({ en: e.en, th: e.th })),
      };
    }
  }
  return out;
}

/** The whole vocabulary entry (word, IPA for both accents, Thai, examples), or null when the id is not in the bank. */
export function getVocabEntry(id: string, root = defaultRoot()): VocabItem | null {
  return vocabIndex(root).get(id) ?? null;
}

/**
 * A lookup bound to ONE vocabulary index: build it once, then ask for as many entries as you like. getVocabEntry builds
 * (outside production) a whole index per call, which is fine for one id and ruinous for a loop over every taught word.
 */
export function vocabReader(root = defaultRoot()): (id: string) => VocabItem | null {
  const index = vocabIndex(root);
  return (id) => index.get(id) ?? null;
}

/**
 * The part of speech a card shows next to its word: the entry's `pos` when another entry of the bank or a bonus deck
 * has the same headword (case-insensitive: "ring" verb / noun), null when the headword is the only one.
 */
function sharedPosOf(index: ReadonlyMap<string, VocabItem>): (v: Pick<VocabItem, "word" | "pos">) => string | null {
  const count = new Map<string, number>();
  for (const v of index.values()) count.set(v.word.toLowerCase(), (count.get(v.word.toLowerCase()) ?? 0) + 1);
  return (v) => ((count.get(v.word.toLowerCase()) ?? 0) > 1 ? v.pos : null);
}

export function sharedHeadwordPos(root = defaultRoot()): (v: Pick<VocabItem, "word" | "pos">) => string | null {
  return sharedPosOf(vocabIndex(root));
}

/** vocabReader and sharedHeadwordPos bound to ONE read of the vocabulary tree (a card needs both). */
export function vocabCardReader(root = defaultRoot()): { read: (id: string) => VocabItem | null; sharedPos: (v: Pick<VocabItem, "word" | "pos">) => string | null } {
  const index = vocabIndex(root);
  return { read: (id) => index.get(id) ?? null, sharedPos: sharedPosOf(index) };
}

/** Every entry of the bank (every folder under content/vocab/, bonus decks included), in index order. */
export function allVocabEntries(root = defaultRoot()): VocabItem[] {
  return [...vocabIndex(root).values()];
}

const teachingDays = new Map<string, ReadonlyMap<string, number>>();

/**
 * vocab id -> the lesson day that teaches it (lesson.vocab; a word is taught as new once). Bonus words are not in it.
 * A missing or broken lesson file is skipped: only its own words have no day.
 */
export function getTeachingDays(root = defaultRoot()): ReadonlyMap<string, number> {
  if (cached() && teachingDays.has(root)) return teachingDays.get(root)!;
  const out = new Map<string, number>();
  for (let d = 1; d <= 365; d++) {
    let lesson: Lesson | null = null;
    try {
      lesson = getLesson(d, root);
    } catch {
      continue;
    }
    for (const id of lesson?.vocab ?? []) if (!out.has(id)) out.set(id, d);
  }
  if (cached()) teachingDays.set(root, out);
  return out;
}

const taught = new Map<string, ReadonlyMap<string, string>>();

/**
 * Every word taught on or before `day` (vocab id -> word): what deriveTags needs, so review days that teach
 * nothing still get vocab tags. A lesson file that is broken is skipped (its words are simply not tagged)
 * rather than failing every attempt; `content:validate` is where broken files are reported.
 */
export function getTaughtWords(day: number, root = defaultRoot()): ReadonlyMap<string, string> {
  const last = Math.min(Math.max(Math.trunc(day), 0), 365);
  const key = `${root}\0${last}`;
  if (cached() && taught.has(key)) return taught.get(key)!;
  const index = vocabIndex(root);
  const out = new Map<string, string>();
  for (let d = 1; d <= last; d++) {
    let lesson: Lesson | null = null;
    try {
      lesson = getLesson(d, root);
    } catch {
      continue;
    }
    for (const id of lesson?.vocab ?? []) {
      const v = index.get(id);
      if (v) out.set(id, v.word);
    }
  }
  if (cached()) taught.set(key, out);
  return out;
}

const bonusDecks = new Map<string, BonusDeck[]>();

/**
 * The bonus word decks (content/vocab/oxford-3000-bonus/<level>.json), one per level, lowest first, ids in file order.
 * A missing or unreadable file is an empty deck; an entry that fails the schema is skipped (content:validate reports it).
 */
export function getBonusDecks(root = defaultRoot()): BonusDeck[] {
  if (cached() && bonusDecks.has(root)) return bonusDecks.get(root)!;
  const decks = BONUS_LEVELS.map((level): BonusDeck => {
    const file = path.join(root, "vocab", BONUS_DIR, `${level.toLowerCase()}.json`);
    let raw: unknown = [];
    try {
      if (fs.existsSync(file)) raw = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    } catch {
      raw = [];
    }
    const ids = Array.isArray(raw) ? raw.flatMap((e) => { const r = vocabItemSchema.safeParse(e); return r.success ? [r.data.id] : []; }) : [];
    return { level, ids };
  });
  if (cached()) bonusDecks.set(root, decks);
  return decks;
}

const jigsawCollections = new Map<string, readonly JigsawPicture[]>();

/**
 * Every word picture of content/jigsaw/ (NNN-<word>.json), parsed with the full picture schema and ordered by n; [] when the
 * folder is missing. Any problem (a stray entry, a file that is not a valid picture, n or word not matching the name, a gap
 * or repeat in n, fromDay going down) throws: a broken collection is never served (the buy and guess handlers answer 500,
 * which the offline queue retries). `content:validate` reports the same problems, and also checks each word against its
 * fromDay lesson (rule jigsaw-lesson), which needs the lessons and is not repeated here.
 */
export function getJigsawCollection(root = defaultRoot()): readonly JigsawPicture[] {
  if (cached() && jigsawCollections.has(root)) return jigsawCollections.get(root)!;
  const dir = path.join(root, "jigsaw");
  const loaded: LoadedPicture[] = [];
  const problems: Problem[] = [];
  if (fs.existsSync(dir)) {
    for (const e of fs.readdirSync(/*turbopackIgnore: true*/ dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const r = readPictureFile(root, dir, e);
      problems.push(...r.problems);
      if (r.loaded) loaded.push(r.loaded);
    }
  }
  problems.push(...collectionProblems(loaded, path.join(path.basename(root), "jigsaw")));
  if (problems.length) throw new ContentError(problems);
  const collection = loaded.map((l) => l.picture).sort((a, b) => a.n - b.n);
  if (cached()) jigsawCollections.set(root, collection);
  return collection;
}

/** Word picture `n`, or null when the collection has none with that number. A broken collection throws (getJigsawCollection). */
export function getJigsawPicture(n: number, root = defaultRoot()): JigsawPicture | null {
  return getJigsawCollection(root).find((p) => p.n === n) ?? null;
}
