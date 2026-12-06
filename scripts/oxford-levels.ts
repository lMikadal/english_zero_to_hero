// `pnpm vocab:oxford <oxford-3000-text> [--write] [--missing <out.json>]` (inside the container).
// Sets the Oxford metadata of every bank word from the real Oxford 3000 by CEFR level list: `oxford.level` is the list's
// level for words in the list; words not in it get `list: "none"` and keep their level as the course's own estimate.
// With --write, entries are rewritten in place (layout kept) and moved to the file of their list and level
// (content/vocab/oxford-3000/<level>.json or content/vocab/outside-oxford/<level>.json), ordered by the day that teaches them.
// The list file is Oxford's (pdftotext of "The Oxford 3000 by CEFR level", reading order) and is never committed; nor is
// --missing, which writes the list rows no bank word matches (the bonus-deck input). Rules: src/lib/oxford/match.ts.
import fs from "node:fs";
import path from "node:path";
import { bankFileFor, joinEntries, setOxford, splitEntries } from "../src/lib/oxford/bank-files";
import { DECISIONS } from "../src/lib/oxford/decisions";
import { buildOxfordIndex, matchBankItem, type MatchDecisions, type MatchResult } from "../src/lib/oxford/match";
import { OXFORD_LEVELS, parseOxfordList, type OxfordRow } from "../src/lib/oxford/parse-list";

type Item = { id: string; word: string; pos: string; oxford: { list: string; level: string }; forms?: Record<string, string> };

const args = process.argv.slice(2);
const listPath = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--missing");
if (!listPath) {
  console.error("usage: pnpm vocab:oxford <oxford-3000-text> [--write] [--missing <out.json>]");
  process.exit(2);
}
const write = args.includes("--write");
const missingPath = args.includes("--missing") ? args[args.indexOf("--missing") + 1] : undefined;
const root = path.resolve(process.cwd(), "content");
const vocabDir = path.join(root, "vocab");

const rows = parseOxfordList(fs.readFileSync(listPath, "utf8"));
const index = buildOxfordIndex(rows);

// the day that introduces each word (lesson `vocab`)
const introDay = new Map<string, number>();
for (const f of fs.readdirSync(path.join(root, "lessons")).filter((f) => /^day-\d{3}\.json$/.test(f))) {
  const lesson = JSON.parse(fs.readFileSync(path.join(root, "lessons", f), "utf8")) as { day: number; vocab: string[] };
  for (const id of lesson.vocab) if (!introDay.has(id)) introDay.set(id, lesson.day);
}

// every bank file this script owns (Oxford 5000 is not touched)
const files = ["oxford-3000", "outside-oxford"].flatMap((dir) =>
  fs.existsSync(path.join(vocabDir, dir)) ? fs.readdirSync(path.join(vocabDir, dir)).filter((f) => f.endsWith(".json")).sort().map((f) => `${dir}/${f}`) : [],
);
type Planned = { id: string; text: string; from: string; to: string; order: number; item: Item; result: MatchResult; newList: "3000" | "none"; newLevel: string };
const planned: Planned[] = [];
const used = { senseLevel: new Set<string>(), otherPos: new Set<string>(), lemma: new Set<string>() };
const decisions: MatchDecisions = DECISIONS;
const problems: string[] = [];
for (const file of files) {
  const text = fs.readFileSync(path.join(vocabDir, file), "utf8");
  const items = JSON.parse(text) as Item[];
  splitEntries(text).forEach((block, i) => {
    const item = items[i];
    for (const k of ["senseLevel", "otherPos", "lemma"] as const) if (decisions[k]?.[item.id] !== undefined) used[k].add(item.id);
    const result = matchBankItem(item, index, decisions);
    if (result.kind === "ambiguous") {
      problems.push(`${item.id}: "${item.word}" (${item.pos}) is at ${result.levels.join(" and ")} by sense; choose one in src/lib/oxford/decisions.ts senseLevel`);
      return;
    }
    const newList = result.kind === "in-list" ? "3000" : "none";
    const newLevel = result.kind === "in-list" ? result.level : item.oxford.level;
    planned.push({ id: item.id, text: block.text, from: file, to: bankFileFor(newList, newLevel), order: planned.length, item, result, newList, newLevel });
  });
}
for (const k of ["senseLevel", "otherPos", "lemma"] as const) {
  for (const id of Object.keys(decisions[k] ?? {})) if (!used[k].has(id)) problems.push(`decisions.${k}: ${id} is not in the bank`);
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}

// ---- report
const count = <T,>(xs: T[], key: (x: T) => string) => xs.reduce<Record<string, number>>((m, x) => ((m[key(x)] = (m[key(x)] ?? 0) + 1), m), {});
const perLevel = count(rows, (r) => r.level);
console.log(`Oxford list: ${rows.length} rows (${OXFORD_LEVELS.map((l) => `${l} ${perLevel[l] ?? 0}`).join(", ")}), ${new Set(rows.map((r) => `${r.word.toLowerCase()}#${r.homograph ?? ""}`)).size} distinct headwords (homographs apart)`);
console.log(`Bank: ${planned.length} words`);
const inList = planned.filter((p) => p.newList === "3000");
const outside = planned.filter((p) => p.newList === "none");
console.log(`In the Oxford 3000: ${inList.length}; outside: ${outside.length}`);
console.log("Old level -> new level (in the list):", JSON.stringify(count(inList, (p) => `${p.item.oxford.level}->${p.newLevel}`)));
console.log("Taught words per real level:", JSON.stringify(count(inList, (p) => p.newLevel)), "outside per course level:", JSON.stringify(count(outside, (p) => p.newLevel)));
const reasons = count(outside, (p) => (p.result.kind === "not-in-list" ? p.result.reason : "?"));
console.log("Outside, by reason:", JSON.stringify(reasons));
for (const p of outside) {
  if (p.result.kind === "not-in-list" && p.result.reason === "pos") console.log(`  pos not listed: ${p.item.word} (${p.item.pos}); Oxford: ${p.result.listed.map((l) => `${l.pos.join("/")} ${l.level}`).join(", ")}`);
}
const spelled = inList.filter((p) => p.result.kind === "in-list" && p.result.spelling);
console.log("Matched through another form:", spelled.map((p) => `${p.item.word}->${p.result.kind === "in-list" ? p.result.spelling : ""}`).join(", "));
const moves = count(planned.filter((p) => p.from !== p.to), (p) => `${p.from} -> ${p.to}`);
console.log("File moves:", JSON.stringify(moves, null, 1));

// Oxford rows no bank word matched
const matchedRows = new Set<OxfordRow>(inList.flatMap((p) => (p.result.kind === "in-list" ? p.result.rows : [])));
const missing = rows.filter((r) => !matchedRows.has(r));
console.log("Oxford rows not taught, per level:", JSON.stringify(count(missing, (r) => r.level)));
if (missingPath) {
  const byLevel = Object.fromEntries(OXFORD_LEVELS.map((l) => [l, missing.filter((r) => r.level === l).map((r) => ({ word: r.word, ...(r.variants ? { variants: r.variants } : {}), ...(r.homograph ? { homograph: r.homograph } : {}), ...(r.note ? { note: r.note } : {}), pos: r.pos }))]));
  fs.writeFileSync(missingPath, `${JSON.stringify({ source: path.basename(listPath), note: "Oxford 3000 rows (headword, part of speech, level) that no bank word matches. Oxford's list: do not commit.", counts: count(missing, (r) => r.level), byLevel }, null, 1)}\n`);
  console.log(`Wrote ${missingPath}`);
}

if (write) {
  const out = new Map<string, Planned[]>();
  for (const p of planned) out.set(p.to, [...(out.get(p.to) ?? []), p]);
  for (const file of new Set([...files, ...out.keys()])) {
    const list = (out.get(file) ?? []).sort((a, b) => (introDay.get(a.id) ?? Infinity) - (introDay.get(b.id) ?? Infinity) || a.order - b.order);
    const abs = path.join(vocabDir, file);
    if (list.length === 0) {
      fs.rmSync(abs, { force: true });
      continue;
    }
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, joinEntries(list.map((p) => setOxford(p.text, p.newList, p.newLevel))));
  }
  console.log("Wrote the bank files.");
}
