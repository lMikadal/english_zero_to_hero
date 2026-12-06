// Text-level edits of the vocab bank files, so a script can change `oxford` and move entries between files without
// re-formatting the hand-written JSON (each entry keeps its own layout). Pure. Used by scripts/oxford-levels.ts.

export type EntryBlock = { id: string; text: string };

/** The entry blocks of a bank file: each starts at a line "  {" and ends at a line "  }" (two-space indent). */
export function splitEntries(fileText: string): EntryBlock[] {
  const lines = fileText.replace(/\n$/, "").split("\n");
  if (lines[0] !== "[" || lines[lines.length - 1] !== "]") throw new Error("a bank file must start with a line [ and end with a line ]");
  const blocks: EntryBlock[] = [];
  let start = -1;
  lines.slice(1, -1).forEach((line, i) => {
    if (line === "  {") start = i;
    else if (line === "  }" || line === "  },") {
      const text = [...lines.slice(1 + start, 1 + i), "  }"].join("\n");
      blocks.push({ id: (JSON.parse(text) as { id: string }).id, text });
      start = -1;
    }
  });
  const expected = (JSON.parse(fileText) as { id: string }[]).map((e) => e.id);
  if (JSON.stringify(expected) !== JSON.stringify(blocks.map((b) => b.id)) || joinEntries(blocks.map((b) => b.text)) !== fileText) {
    throw new Error("the file does not split cleanly into entry blocks (an entry not delimited by lines \"  {\" / \"  }\")");
  }
  return blocks;
}

export function joinEntries(texts: readonly string[]): string {
  return texts.length === 0 ? "[]\n" : `[\n${texts.join(",\n")}\n]\n`;
}

/** Sets list and level inside the entry's oxford object, keeping its layout. */
export function setOxford(text: string, list: string, level: string): string {
  const m = /"oxford":\s*\{[^}]*\}/.exec(text);
  if (!m || !/"list":\s*"[^"]*"/.test(m[0]) || !/"level":\s*"[^"]*"/.test(m[0])) {
    throw new Error(`no "oxford": { "list", "level" } object in entry ${/"id":\s*"([^"]+)"/.exec(text)?.[1] ?? "(no id)"}`);
  }
  const next = m[0].replace(/("list":\s*")[^"]*"/, `$1${list}"`).replace(/("level":\s*")[^"]*"/, `$1${level}"`);
  return text.slice(0, m.index) + next + text.slice(m.index + m[0].length);
}

/** Where an entry lives, relative to content/vocab/: Oxford 3000 words by real level, the others by the course's level. */
export function bankFileFor(list: "3000" | "none", level: string): string {
  return `${list === "3000" ? "oxford-3000" : "outside-oxford"}/${level.toLowerCase()}.json`;
}
