// Parser for the text of "The Oxford 3000 by CEFR level" PDF (`pdftotext`, reading order, NOT -layout). Pure: the
// caller reads the file. Only headword, part of speech and CEFR level are taken (docs/VOCABULARY.md section 7); the list
// itself is Oxford's and is never committed. Used by scripts/oxford-levels.ts.

export const OXFORD_LEVELS = ["A1", "A2", "B1", "B2"] as const;
export type OxfordLevel = (typeof OXFORD_LEVELS)[number];

export type OxfordRow = {
  /** The headword as printed, without the homograph number (close1 -> close). */
  word: string;
  /** Other headwords printed on the same line ("a, an" -> word "a", variants ["an"]). */
  variants?: string[];
  /** The homograph number printed after the headword (close1 -> 1). */
  homograph?: number;
  /** The bracketed sense note, e.g. "money" in "bank (money)". */
  note?: string;
  /** Full names, in the bank's vocabulary (noun, verb, modal verb, ...). */
  pos: string[];
  level: OxfordLevel;
};

/** Oxford abbreviation -> the bank's part-of-speech name. Longer keys first so "modal v." wins over "v.". */
const POS: readonly (readonly [abbr: string, name: string])[] = [
  ["indefinite article", "indefinite article"],
  ["definite article", "definite article"],
  ["infinitive marker", "infinitive marker"],
  ["auxiliary v.", "auxiliary verb"],
  ["modal v.", "modal verb"],
  ["exclam.", "exclamation"],
  ["number", "number"],
  ["prep.", "preposition"],
  ["conj.", "conjunction"],
  ["pron.", "pronoun"],
  ["adj.", "adjective"],
  ["adv.", "adverb"],
  ["det.", "determiner"],
  ["noun.", "noun"], // "per cent noun., adj./adv." (A2) is spelled out once in the PDF
  ["n.", "noun"],
  ["v.", "verb"],
];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const POS_ALT = POS.map(([a]) => esc(a)).join("|");
/** headword (lazy, at least one char) + optional (note) + a separated list of parts of speech to the end of the line. */
const LINE = new RegExp(`^(.+?)(?:\\s+\\(([^)]*)\\))?\\s+((?:${POS_ALT})(?:\\s*[,/]\\s*(?:${POS_ALT}))*)$`);
const FURNITURE = [/^© Oxford University Press$/, /^\d+ \/ \d+$/, /^The Oxford 3000 by CEFR level$/];

function parsePos(list: string): string[] {
  return list.split(/\s*[,/]\s*/).map((t) => {
    const hit = POS.find(([a]) => a === t.trim());
    if (!hit) throw new Error(`unknown part of speech "${t}"`);
    return hit[1];
  });
}

export function parseOxfordList(text: string): OxfordRow[] {
  const rows: OxfordRow[] = [];
  let level: OxfordLevel | undefined;
  let pending: { text: string; line: number } | undefined;
  const lines = text.split(/\r?\n/);
  lines.forEach((raw, i) => {
    // eslint-disable-next-line no-control-regex -- pdftotext leaves \f at page breaks and a stray \b after the footer
    const line = raw.replace(/[\u0000-\u001f\u007f™]/g, "").replace(/[‘’]/g, "'").trim();
    if (OXFORD_LEVELS.includes(line as OxfordLevel)) {
      if (pending) throw new Error(`line ${pending.line}: "${pending.text}" is not finished before level ${line}`);
      level = line as OxfordLevel;
      return;
    }
    if (!level || line === "" || FURNITURE.some((re) => re.test(line))) return;
    const joined = pending ? `${pending.text} ${line}` : line;
    const at = pending?.line ?? i + 1;
    if (/[,/]$/.test(joined)) {
      pending = { text: joined, line: at };
      return;
    }
    pending = undefined;
    const m = LINE.exec(joined);
    if (!m) throw new Error(`line ${at}: "${joined}" is not "headword [(note)] part-of-speech"`);
    const [, head, note, posList] = m;
    const heads = head.split(/\s*,\s*/);
    const hm = /^(.*\D)(\d+)$/.exec(heads[0]);
    rows.push({
      word: hm ? hm[1] : heads[0],
      ...(heads.length > 1 ? { variants: heads.slice(1) } : {}),
      ...(hm ? { homograph: Number(hm[2]) } : {}),
      ...(note !== undefined ? { note } : {}),
      pos: parsePos(posList),
      level,
    });
  });
  if (pending) throw new Error(`line ${pending.line}: "${pending.text}" ends with an open part-of-speech list`);
  return rows;
}
