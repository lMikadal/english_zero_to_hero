// Result files of the eval: evals/writing/results/<date>-<model>.json, one per model and run. They hold the model's
// answers (to the synthetic dataset), usage, cost and latency: never a key, a header or anything from the environment.
// A file is continued by later runs of the same dataset and prompt until it is complete (resume, nothing paid twice).
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { AiModel } from "../config";
import type { AiEffort } from "../port";
import { WRITING_EFFORT, WRITING_MAX_TOKENS, WRITING_SYSTEM_PROMPT } from "../writing/prompt";
import { WRITING_FEEDBACK_FORMAT } from "../writing/schema";
import type { JudgeResult, ThaiSample } from "./judge";
import type { ItemRun } from "./score";

export const RESULTS_DIR = "evals/writing/results";

export type ResultFile = {
  format: 1;
  model: AiModel;
  /** the day the file was started (UTC), also in its name */
  date: string;
  datasetHash: string;
  promptHash: string;
  effort: AiEffort;
  maxTokens: number;
  /** complete = every item has a final answer (ok, or a billed failure); unbilled errors are retried by the next run */
  status: "partial" | "complete";
  runs: Record<string, ItemRun>;
  /** the Thai explanations sampled for the rubric (seeded), for the owner to read */
  thaiSample: ThaiSample[];
  judge: { model: AiModel; results: JudgeResult[] } | null;
  /** what earlier judges (another JUDGE_MODEL) cost in this file: still counted in the spend cap */
  judgePriorSpendMicroUsd?: number;
  /** why the last run that wrote this file stopped early (absent when it ran to the end) */
  stopReason?: string;
};

/** What the model is asked: system prompt, schema, effort and max_tokens. A change starts new result files. */
export function promptHash(): string {
  const what = JSON.stringify({ system: WRITING_SYSTEM_PROMPT, format: WRITING_FEEDBACK_FORMAT, effort: WRITING_EFFORT, maxTokens: WRITING_MAX_TOKENS });
  return createHash("sha256").update(what).digest("hex").slice(0, 12);
}

export function resultFileName(date: string, model: string): string {
  return `${date}-${model}.json`;
}

const looksLikeResult = (x: unknown): x is ResultFile =>
  typeof x === "object" && x !== null && (x as ResultFile).format === 1 && typeof (x as ResultFile).model === "string" && typeof (x as ResultFile).runs === "object";

/** Every result file in `dir`, oldest name first. Files that do not parse are skipped. */
export function readResultFiles(dir: string): ResultFile[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => /^\d{4}-\d{2}-\d{2}-.+\.json$/.test(f))
    .sort()
    .flatMap((f) => {
      try {
        const json: unknown = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
        return looksLikeResult(json) ? [json] : [];
      } catch {
        return [];
      }
    });
}

/** Written to a temporary file and renamed, so a crash never leaves half a file (the answers in it are paid for). */
export function writeResultFile(dir: string, file: ResultFile): string {
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, resultFileName(file.date, file.model));
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(file, null, 2)}\n`);
  fs.renameSync(tmp, target);
  return target;
}

/** One paid run at a time: two would both pay for the same items. Created exclusively, removed when the run ends. */
export const LOCK_FILE = ".run.lock";

export type Lock = { ok: true; release: () => void } | { ok: false; holder: string; path: string };

/** `owner` is written into the lock (e.g. "pid 1234 at <time>"); release() removes it only while it is still ours. */
export function acquireLock(dir: string, owner: string): Lock {
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, LOCK_FILE);
  try {
    fs.writeFileSync(target, `${owner}\n`, { flag: "wx" });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    let holder = "";
    try {
      holder = fs.readFileSync(target, "utf8").trim();
    } catch {
      // removed in between: still report it as held, the owner runs again
    }
    return { ok: false, holder, path: target };
  }
  return { ok: true, release: () => releaseLockIfMine(dir, owner) };
}

export function releaseLockIfMine(dir: string, owner: string): void {
  const target = path.join(dir, LOCK_FILE);
  try {
    if (fs.readFileSync(target, "utf8").trim() === owner) fs.rmSync(target);
  } catch {
    // already gone
  }
}
