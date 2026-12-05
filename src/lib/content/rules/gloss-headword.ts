// Rule "gloss-no-headword": an entry's Thai gloss (`th`) must not contain its own headword or a listed form of it. The
// Thai->English flashcard, spell_word and vocab_match show the gloss and ask for the English word, so a gloss with the
// word in it prints its own answer ("แม้จะ ... (despite + คำนาม)" on the card for despite). Usage examples that contain
// the word in a longer phrase ("at home = ที่บ้าน") give it away too and are flagged; OTHER English words are fine as
// hints ("bigger ..." on the card for than). Whole word, case-insensitive; each part of a "/" list in `forms` is a form,
// a two-word form ("more fluent", "gave up") counts only as the whole phrase, and the markers `pattern` / `gradable` are
// not forms. ERROR: the whole bank, taught or not, no escape hatch: say the pattern in Thai or write "..." instead.
import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const GLOSS_HEADWORD_RULE = "gloss-no-headword";

const NOT_FORMS = new Set(["pattern", "gradable"]);

/** The headword and its listed forms, lower-case; values split on "/"; only letters, spaces, ' and - kept. */
export function ownWords(word: string, forms: Record<string, string> | undefined): string[] {
  const values = [word, ...Object.entries(forms ?? {}).filter(([k]) => !NOT_FORMS.has(k)).map(([, v]) => v)];
  const out = values.flatMap((v) => v.split("/")).map((v) => v.trim().toLowerCase().replace(/’/g, "'"));
  return [...new Set(out.filter((v) => /^[a-z][a-z' -]*$/.test(v)))];
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+");

export function checkGlossHeadword(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const [id, { item, file }] of ctx.bank) {
    const th = item.th.replace(/’/g, "'");
    const found = ownWords(item.word, item.forms).filter((w) => new RegExp(`(?<![A-Za-z'])${escape(w)}(?![A-Za-z])`, "i").test(th));
    if (!found.length) continue;
    problems.push({
      rule: GLOSS_HEADWORD_RULE, file, id,
      message: `th "${item.th}" contains ${found.map((w) => `"${w}"`).join(", ")}, the answer of its own card: the Thai->English flashcard, spell_word and vocab_match show this gloss and ask for "${item.word}". Keep the hint without the word: describe the pattern in Thai ("ตามด้วยคำนาม หรือ -ing") or write "..." in its place.`,
    });
  }
  return problems;
}
