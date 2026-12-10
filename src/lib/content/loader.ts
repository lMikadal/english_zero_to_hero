// Reads and schema-validates content files. Pure file IO + Zod; cross-file rules live in validate.ts.
import fs from "node:fs";
import path from "node:path";
import type { ZodType } from "zod";
import { PICTURE_WEEKS } from "@/lib/rewards/config";
import { checkpointSchema, isCheckpointDay, type Checkpoint } from "./checkpoint-schema";
import { jigsawPictureSchema, type JigsawPicture } from "./jigsaw-schema";
import { PHONEME_DRILL_CODE_PATTERN, lessonSchema, phonemeDrillSchema, vocabItemSchema, type Lesson, type PhonemeDrill, type VocabItem } from "./schema";

/** `rule` names a content rule family (src/lib/content/rules/); the CLI groups problems by it. */
export type Problem = { file: string; id?: string; message: string; rule?: string;
  /** "warning" is printed but does not fail the validation; the default is an error. */
  severity?: "warning" };
export type LoadedLesson = { file: string; lesson: Lesson };
export type LoadedVocab = { file: string; items: VocabItem[] };
export type LoadedCheckpoint = { file: string; checkpoint: Checkpoint };
export type LoadedPhonemeDrill = { file: string; drill: PhonemeDrill };
export type LoadedPicture = { file: string; picture: JigsawPicture };
/** `checkpoints`, `drills` and `pictures` are optional so content built without any (tests, fixtures) still compiles. */
export type ContentData = { lessons: LoadedLesson[]; vocab: LoadedVocab[]; checkpoints?: LoadedCheckpoint[]; drills?: LoadedPhonemeDrill[]; pictures?: LoadedPicture[]; failedVocabIds?: string[] };

export class ContentError extends Error {
  constructor(readonly problems: Problem[]) {
    super(problems.map(formatProblem).join("\n"));
    this.name = "ContentError";
  }
}

export function formatProblem(p: Problem): string {
  return `${p.file}${p.id ? ` [${p.id}]` : ""}: ${p.message}`;
}

/** `sections[0].exercises[2].answer`, or `[3].topics` for a top-level array. */
export function formatPath(segments: readonly PropertyKey[]): string {
  return segments.reduce<string>((acc, s) => {
    if (typeof s === "number") return `${acc}[${s}]`;
    return acc ? `${acc}.${String(s)}` : String(s);
  }, "");
}

/** The nearest `id` on the way down `path`, so a schema error can name its exercise or word. */
function idAlong(data: unknown, segments: readonly PropertyKey[]): string | undefined {
  let found: string | undefined;
  let cur = data;
  const take = () => {
    const id = (cur as { id?: unknown } | null)?.id;
    if (cur && typeof cur === "object" && typeof id === "string") found = id;
  };
  for (const s of segments) {
    take();
    if (cur === null || typeof cur !== "object") break;
    cur = (cur as Record<PropertyKey, unknown>)[s];
  }
  take();
  return found;
}

function readJson(abs: string, display: string): { raw?: unknown; problem?: Problem } {
  try {
    return { raw: JSON.parse(fs.readFileSync(abs, "utf8").replace(/^\uFEFF/, "")) };
  } catch (e) {
    return { problem: { file: display, message: `cannot read as JSON: ${(e as Error).message}` } };
  }
}

function issueProblems(display: string, raw: unknown, issues: readonly { path: readonly PropertyKey[]; message: string }[], prefix: PropertyKey[] = []): Problem[] {
  return issues.map((i) => {
    const full = [...prefix, ...i.path];
    return { file: display, id: idAlong(raw, full), message: `${formatPath(full) || "(root)"}: ${i.message}` };
  });
}

function parseFile<T>(abs: string, display: string, schema: ZodType<T>): { data?: T; problems: Problem[] } {
  const { raw, problem } = readJson(abs, display);
  if (problem) return { problems: [problem] };
  const r = schema.safeParse(raw);
  if (r.success) return { data: r.data, problems: [] };
  return { problems: issueProblems(display, raw, r.error.issues) };
}

/** Vocab files are validated entry by entry so one bad word does not drop the rest. */
function parseVocabFile(abs: string, display: string): { items: VocabItem[]; failedIds: string[]; problems: Problem[] } {
  const { raw, problem } = readJson(abs, display);
  if (problem) return { items: [], failedIds: [], problems: [problem] };
  if (!Array.isArray(raw)) return { items: [], failedIds: [], problems: [{ file: display, message: "(root): vocab file must be a JSON array of words" }] };
  const items: VocabItem[] = [];
  const failedIds: string[] = [];
  const problems: Problem[] = [];
  raw.forEach((entry, i) => {
    const r = vocabItemSchema.safeParse(entry);
    if (r.success) return items.push(r.data);
    const id = (entry as { id?: unknown } | null)?.id;
    if (typeof id === "string") failedIds.push(id);
    problems.push(...issueProblems(display, raw, r.error.issues, [i]));
  });
  return { items, failedIds, problems };
}

const displayName = (root: string, abs: string) =>
  path.posix.join(path.basename(root), path.relative(root, abs).split(path.sep).join("/"));

const isDir = (p: string) => fs.existsSync(p) && fs.statSync(p).isDirectory();

/** Loads every lesson and vocab file under `root`, collecting problems instead of throwing. */
export function readContent(root: string): ContentData & { problems: Problem[] } {
  const problems: Problem[] = [];
  const lessons: LoadedLesson[] = [];
  const vocab: LoadedVocab[] = [];
  const checkpoints: LoadedCheckpoint[] = [];
  const failedVocabIds: string[] = [];
  const dirs = { lessons: path.join(root, "lessons"), vocab: path.join(root, "vocab") };
  if (!isDir(root)) {
    return { lessons, vocab, problems: [{ file: path.basename(root), message: "content directory not found" }] };
  }
  for (const dir of Object.values(dirs)) {
    if (!isDir(dir)) problems.push({ file: displayName(root, dir), message: "directory not found" });
  }

  if (isDir(dirs.lessons)) {
    const entries = fs.readdirSync(/*turbopackIgnore: true*/ dirs.lessons, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      const abs = path.join(dirs.lessons, e.name);
      const display = displayName(root, abs);
      if (!e.isFile() || !/^day-\d{3}\.json$/.test(e.name)) {
        problems.push({ file: display, message: "unexpected entry in lessons/ (only regular files named day-XXX.json are allowed)" });
        continue;
      }
      const r = parseFile(abs, display, lessonSchema);
      problems.push(...r.problems);
      if (r.data) lessons.push({ file: display, lesson: r.data });
    }
    if (entries.length === 0) problems.push({ file: displayName(root, dirs.lessons), message: "no lesson files found" });
  }

  if (isDir(dirs.vocab)) {
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(/*turbopackIgnore: true*/ dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        const abs = path.join(dir, e.name);
        if (e.isDirectory()) walk(abs);
        else if (!e.isFile() || !e.name.endsWith(".json")) {
          problems.push({ file: displayName(root, abs), message: "unexpected file in vocab/ (only .json files are allowed)" });
        } else {
          const r = parseVocabFile(abs, displayName(root, abs));
          problems.push(...r.problems);
          failedVocabIds.push(...r.failedIds);
          vocab.push({ file: displayName(root, abs), items: r.items });
        }
      }
    };
    walk(dirs.vocab);
    if (!vocab.some((v) => v.items.length > 0) && failedVocabIds.length === 0) {
      problems.push({ file: displayName(root, dirs.vocab), message: "no vocab words found" });
    }
  }

  // checkpoints/ is optional: no folder, or an empty one, is fine (no monthly test yet)
  const cpDir = path.join(root, "checkpoints");
  if (isDir(cpDir)) {
    for (const e of fs.readdirSync(/*turbopackIgnore: true*/ cpDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(cpDir, e.name);
      const display = displayName(root, abs);
      if (!e.isFile() || !/^checkpoint-\d{3}\.json$/.test(e.name)) {
        problems.push({ file: display, message: "unexpected entry in checkpoints/ (only regular files named checkpoint-XXX.json are allowed)" });
        continue;
      }
      const r = parseFile(abs, display, checkpointSchema);
      problems.push(...r.problems);
      if (r.data) checkpoints.push({ file: display, checkpoint: r.data });
    }
  }

  // drills/ is optional too: one sound drill file per phoneme code (docs/CONTENT_SCHEMA.md "คลังบทฝึกเสียง")
  const drills: LoadedPhonemeDrill[] = [];
  const drillDir = path.join(root, "drills");
  if (isDir(drillDir)) {
    for (const e of fs.readdirSync(/*turbopackIgnore: true*/ drillDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(drillDir, e.name);
      const display = displayName(root, abs);
      const m = PHONEME_DRILL_FILE.exec(e.name);
      if (!e.isFile() || !m) {
        problems.push({ file: display, message: "unexpected entry in drills/ (only regular files named phoneme-<code>.json, code = lower-case letters, are allowed)" });
        continue;
      }
      const r = parseFile(abs, display, phonemeDrillSchema);
      problems.push(...r.problems);
      if (!r.data) continue;
      if (r.data.phoneme !== m[1]) problems.push({ file: display, message: codeMismatch(r.data.phoneme, m[1]) });
      else drills.push({ file: display, drill: r.data });
    }
  }

  // jigsaw/ is optional: one picture per course week (docs/CONTENT_SCHEMA.md "ภาพจิ๊กซอว์"); the whole check is the schema
  // plus "the week in the body is the week in the file name"
  const pictures: LoadedPicture[] = [];
  const jigsawDir = path.join(root, "jigsaw");
  if (isDir(jigsawDir)) {
    for (const e of fs.readdirSync(/*turbopackIgnore: true*/ jigsawDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(jigsawDir, e.name);
      const display = displayName(root, abs);
      const week = pictureWeekOf(e.name);
      if (!e.isFile() || week === null) {
        problems.push({ file: display, message: "unexpected entry in jigsaw/ (only regular files named week-NN.json, NN = 01..53, are allowed)" });
        continue;
      }
      const r = parseFile(abs, display, jigsawPictureSchema);
      problems.push(...r.problems);
      if (!r.data) continue;
      if (r.data.week !== week) problems.push({ file: display, message: weekMismatch(r.data.week, week) });
      else pictures.push({ file: display, picture: r.data });
    }
  }
  return { lessons, vocab, checkpoints, drills, pictures, failedVocabIds, problems };
}

/** The week of a picture file name week-NN.json (01..53), or null. */
function pictureWeekOf(name: string): number | null {
  const m = /^week-(\d{2})\.json$/.exec(name);
  const week = m ? Number(m[1]) : 0;
  return week >= 1 && week <= PICTURE_WEEKS ? week : null;
}
const weekMismatch = (inFile: number, inName: number) => `the file says week ${inFile} but its name is for week ${inName} (rename the file or fix week)`;

const PHONEME_DRILL_FILE = /^phoneme-([a-z]+)\.json$/;
const codeMismatch = (inFile: string, inName: string) => `the file says phoneme "${inFile}" but its name is for "${inName}" (rename the file or fix phoneme)`;

const defaultRoot = () => path.resolve(process.cwd(), "content");

export function loadLesson(day: number, root = defaultRoot()): Lesson {
  const abs = path.join(root, "lessons", `day-${String(day).padStart(3, "0")}.json`);
  const display = displayName(root, abs);
  if (!fs.existsSync(abs)) throw new ContentError([{ file: display, message: "file not found" }]);
  const r = parseFile(abs, display, lessonSchema);
  if (!r.data) throw new ContentError(r.problems);
  return r.data;
}

/** The checkpoint taken after `afterDay`; throws ContentError when the file is missing or invalid. */
export function loadCheckpoint(afterDay: number, root = defaultRoot()): Checkpoint {
  if (!isCheckpointDay(afterDay)) throw new ContentError([{ file: "checkpoints", message: `${afterDay} is not a checkpoint day (30, 60, ... 360)` }]);
  const abs = path.join(root, "checkpoints", `checkpoint-${String(afterDay).padStart(3, "0")}.json`);
  const display = displayName(root, abs);
  if (!fs.existsSync(abs)) throw new ContentError([{ file: display, message: "file not found" }]);
  const r = parseFile(abs, display, checkpointSchema);
  if (!r.data) throw new ContentError(r.problems);
  if (r.data.afterDay !== afterDay) throw new ContentError([{ file: display, message: `the file says afterDay ${r.data.afterDay} but checkpoint ${afterDay} was requested (rename the file or fix afterDay)` }]);
  return r.data;
}

/** The sound drill file of phoneme `code`; throws ContentError when the code is not a file name, or the file is missing or invalid. */
export function loadPhonemeDrill(code: string, root = defaultRoot()): PhonemeDrill {
  if (!PHONEME_DRILL_CODE_PATTERN.test(code)) throw new ContentError([{ file: "drills", message: `"${code}" is not a phoneme code a drill file can have (lower-case letters)` }]);
  const abs = path.join(root, "drills", `phoneme-${code}.json`);
  const display = displayName(root, abs);
  if (!fs.existsSync(abs)) throw new ContentError([{ file: display, message: "file not found" }]);
  const r = parseFile(abs, display, phonemeDrillSchema);
  if (!r.data) throw new ContentError(r.problems);
  if (r.data.phoneme !== code) throw new ContentError([{ file: display, message: codeMismatch(r.data.phoneme, code) }]);
  return r.data;
}

/** The picture of course week `week` (content/jigsaw/week-NN.json); throws ContentError when the week cannot have one, or the file is missing or invalid. */
export function loadJigsawPicture(week: number, root = defaultRoot()): JigsawPicture {
  if (!Number.isInteger(week) || week < 1 || week > PICTURE_WEEKS) throw new ContentError([{ file: "jigsaw", message: `${week} is not a course week (1..${PICTURE_WEEKS})` }]);
  const abs = path.join(root, "jigsaw", `week-${String(week).padStart(2, "0")}.json`);
  const display = displayName(root, abs);
  if (!fs.existsSync(abs)) throw new ContentError([{ file: display, message: "file not found" }]);
  const r = parseFile(abs, display, jigsawPictureSchema);
  if (!r.data) throw new ContentError(r.problems);
  if (r.data.week !== week) throw new ContentError([{ file: display, message: weekMismatch(r.data.week, week) }]);
  return r.data;
}

function throwIfProblems(problems: Problem[]) {
  if (problems.length) throw new ContentError(problems);
}

export function loadAllLessons(root = defaultRoot()): Lesson[] {
  const r = readContent(root);
  throwIfProblems(r.problems);
  return r.lessons.map((l) => l.lesson).sort((a, b) => a.day - b.day);
}

export function loadVocabBank(root = defaultRoot()): VocabItem[] {
  const r = readContent(root);
  throwIfProblems(r.problems);
  return r.vocab.flatMap((v) => v.items);
}
