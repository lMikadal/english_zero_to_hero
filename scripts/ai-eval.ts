// `pnpm ai:eval [estimate|run|doc]` (inside the container; `make ai-eval-estimate`, `make ai-eval CONFIRM=spend MODELS=...`).
// The model-choice eval of the AI writing check (docs/plans/ai-plan.md 4.2, docs/AI_EVAL.md). Logic: src/lib/ai/eval/.
// - estimate (default): NO network, no key needed. Prints the maximum cost of a run per model and in total.
// - run: SPENDS the owner's money. Refused unless CONFIRM=spend, a key is configured and not under vitest/CI
//   (src/lib/ai/eval/run.ts). The Claude client is only loaded in this mode.
// - doc: regenerates docs/AI_EVAL.md from the result files (no network).
import fs from "node:fs";
import path from "node:path";
import { DATASET_PATH, datasetHash, parseDataset } from "../src/lib/ai/eval/dataset";
import { estimateFromEnv, formatEstimate } from "../src/lib/ai/eval/estimate";
import { renderEvalDoc } from "../src/lib/ai/eval/report";
import { RESULTS_DIR, readResultFiles, releaseLockIfMine } from "../src/lib/ai/eval/results";
import type { EvalCallRecord } from "../src/lib/ai/eval/run";

const DOC_PATH = "docs/AI_EVAL.md";
const root = process.cwd();
const mode = process.argv[2] ?? "estimate";

const text = fs.readFileSync(path.join(root, DATASET_PATH), "utf8");
const { items, problems } = parseDataset(text);
if (problems.length) {
  for (const p of problems) console.error(`ERROR ${DATASET_PATH} ${p}`);
  process.exit(1);
}
const hash = datasetHash(text);

/** The ai_calls ledger of the DEV database only (name ending in _dev), when it is reachable and has the local learner. */
async function openLedger(): Promise<{ record: (r: EvalCallRecord) => Promise<void>; close: () => Promise<void> } | null> {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  const name = new URL(url).pathname.replace(/^\//, "");
  if (!name.endsWith("_dev")) {
    console.log(`ledger: skipped (database ${name} is not a _dev database)`);
    return null;
  }
  const { getDb, closeDb } = await import("../src/db/client");
  const { recordCall } = await import("../src/lib/ai/ledger");
  const { LOCAL_USER_ID } = await import("../src/lib/server/current-user");
  const { user } = await import("../src/db/schema");
  const { eq } = await import("drizzle-orm");
  try {
    const rows = await getDb().select({ id: user.id }).from(user).where(eq(user.id, LOCAL_USER_ID));
    if (rows.length === 0) {
      console.log("ledger: skipped (no local learner in the dev database; open the app once to create it)");
      await closeDb();
      return null;
    }
  } catch {
    console.log("ledger: skipped (the dev database is not reachable; start it with make postgres-up to record the calls)");
    await closeDb().catch(() => {});
    return null;
  }
  console.log(`ledger: recording every call in ai_calls of ${name} (feature eval)`);
  return {
    record: (r) => recordCall(getDb(), { userId: LOCAL_USER_ID, feature: r.feature, model: r.model, usage: r.usage, costMicroUsd: r.costMicroUsd, outcome: r.outcome, createdAt: new Date() }),
    close: closeDb,
  };
}

async function main(): Promise<number> {
  if (mode === "estimate") {
    const r = estimateFromEnv(items, process.env);
    if (!r.ok) {
      console.error(r.reason);
      return 1;
    }
    console.log(formatEstimate(r.estimate));
    return 0;
  }
  if (mode === "doc") {
    fs.writeFileSync(path.join(root, DOC_PATH), renderEvalDoc({ datasetHash: hash, items, results: readResultFiles(path.join(root, RESULTS_DIR)) }));
    console.log(`wrote ${DOC_PATH}`);
    return 0;
  }
  if (mode !== "run") {
    console.error(`unknown mode ${mode}: use estimate, run or doc`);
    return 1;
  }
  // the client (and with it the key) is only touched once the cheap refusals have passed
  const { runEval, underCiRunner } = await import("../src/lib/ai/eval/run");
  const mayRun = process.env.CONFIRM === "spend" && !process.env.VITEST && !underCiRunner(process.env);
  // the eval's own client: no SDK retry, 60 s timeout (src/lib/ai/eval/eval-client.ts); the app's client is unchanged
  const port = mayRun ? (await import("../src/lib/ai/eval/eval-client")).createEvalPort(process.env) : null;
  const ledger = mayRun && port ? await openLedger() : null;
  // Ctrl-C, kill or a closed terminal: remove our lock (only ours) so the next run is not refused as "another run"
  const lockOwner = `pid ${process.pid} at ${new Date().toISOString()}`;
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
    process.on(signal, () => {
      releaseLockIfMine(path.join(root, RESULTS_DIR), lockOwner);
      process.exit(130);
    });
  try {
    const outcome = await runEval({
      lockOwner,
      env: process.env,
      port,
      items,
      datasetHash: hash,
      resultsDir: path.join(root, RESULTS_DIR),
      docPath: path.join(root, DOC_PATH),
      now: () => new Date(),
      clock: () => performance.now(),
      record: ledger?.record,
      log: (line) => console.log(line),
    });
    if (outcome.status === "refused") {
      console.error(`refused: ${outcome.reason}`);
      return 1;
    }
    console.log(`${outcome.status}: ${outcome.calls} call(s) this run; reported cost of these result files ${(outcome.spentMicroUsd / 1e6).toFixed(4)} USD of at most ${(outcome.capMicroUsd / 1e6).toFixed(4)}`);
    for (const f of outcome.files) console.log(`result: ${path.relative(root, f)}`);
    console.log(`doc: ${DOC_PATH}`);
    return outcome.status === "done" ? 0 : 2;
  } finally {
    await ledger?.close();
  }
}

main().then(
  (code) => process.exit(code),
  (e: unknown) => {
    console.error(e instanceof Error ? e.message : "ai-eval failed");
    process.exit(1);
  },
);
