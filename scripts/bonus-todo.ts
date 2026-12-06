// `pnpm vocab:bonus-todo <missing.json> [--out <dir>]` (inside the container).
// The work list for the bonus decks (docs/CONTENT_SCHEMA.md "ชุดคำเสริม"): reads the git-ignored list of Oxford 3000 rows
// no bank word matches (`pnpm vocab:oxford <list> --missing <missing.json>`) and writes todo-a1.json ... todo-b2.json next
// to it (or in --out): every row still to write, minus the rows that are a listed form of a bank word (decision A) and the
// rows the decks already have. Nothing is written under content/. Rules: src/lib/oxford/bonus-todo.ts.
import fs from "node:fs";
import path from "node:path";
import { BONUS_LEVELS, isBonusFile } from "../src/lib/bonus/config";
import { bonusTodo, type MissingList, type TodoSource } from "../src/lib/oxford/bonus-todo";

const args = process.argv.slice(2);
const input = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--out");
if (!input) {
  console.error("usage: pnpm vocab:bonus-todo <missing.json> [--out <dir>]");
  process.exit(2);
}
const outDir = args.includes("--out") ? args[args.indexOf("--out") + 1] : path.dirname(input);
const missing = JSON.parse(fs.readFileSync(input, "utf8")) as MissingList;

const bank: TodoSource[] = [];
const decks: TodoSource[] = [];
const walk = (dir: string) => {
  for (const name of fs.readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full);
    else if (name.endsWith(".json")) {
      const rel = path.relative(process.cwd(), full).split(path.sep).join("/");
      for (const v of JSON.parse(fs.readFileSync(full, "utf8")) as TodoSource[]) (isBonusFile(rel) ? decks : bank).push(v);
    }
  }
};
walk(path.resolve(process.cwd(), "content", "vocab"));

const out = bonusTodo(missing, bank, decks);
fs.mkdirSync(outDir, { recursive: true });
for (const level of BONUS_LEVELS) {
  const file = path.join(outDir, `todo-${level.toLowerCase()}.json`);
  fs.writeFileSync(file, `${JSON.stringify(out.todo[level], null, 2)}\n`);
}
const cols = ["rows", "coveredByForm", "inDecks", "sameHeadwordAndPos", "duplicates", "todo", "sameHeadword"] as const;
console.log(["level", ...cols].join("\t"));
for (const level of BONUS_LEVELS) console.log([level, ...cols.map((c) => out.counts[level][c])].join("\t"));
console.log("(coveredByForm = decision A; sameHeadword = todo rows of decision B; sameHeadwordAndPos = a second sense of a taught word, left out)");
const total = BONUS_LEVELS.reduce((n, l) => n + out.counts[l].todo, 0);
console.log(`todo: ${total} entries -> ${path.join(outDir, "todo-{a1,a2,b1,b2}.json")}`);
console.log(`covered as a form of a bank word (A): ${out.coveredByForm.map((r) => `${r.word}=${r.formOf}`).join(", ")}`);
console.log(`second sense, same part of speech (needs a decision): ${out.sameHeadwordAndPos.map((r) => `${r.word} ${r.pos}${r.note ? ` (${r.note})` : ""} ${r.level} = ${r.taught}`).join(", ") || "none"}`);
console.log(`repeated rows: ${out.duplicates.map((r) => `${r.word} = ${r.of}`).join(", ") || "none"}`);
