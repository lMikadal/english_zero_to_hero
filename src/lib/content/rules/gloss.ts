// Rule: flashcard gloss uniqueness. The Thai->English card shows an entry's whole `th` string, so what the learner SEES
// decides: two taught entries that share an identical gloss item INCLUDING its parenthetical qualifier cannot be told
// apart on the card (error, no escape hatch: disambiguate the gloss). Items that are identical only once the qualifiers
// are removed ("ไม่ (คำตอบ)" / "ไม่ (วางหลัง is)") are different cards but a near-clash: reported as a warning.
import type { Problem } from "../loader";
import { bonusEntries } from "./bonus";
import type { RuleContext } from "./context";

export const GLOSS_RULE = "gloss-unique";

const clean = (s: string) => s.normalize("NFC").replace(/[​-‍﻿]/g, "").replace(/\s+/g, " ").trim();

/** Items of a gloss: split on commas (also ，) outside parentheses; qualifiers kept; NFC, one-space, no zero-width. */
export function glossItems(th: string): string[] {
  const items: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of clean(th)) {
    if (ch === "(" || ch === "（") depth++;
    if ((ch === ")" || ch === "）") && depth > 0) depth--;
    if ((ch === "," || ch === "，") && depth === 0) {
      items.push(cur);
      cur = "";
    } else cur += ch;
  }
  items.push(cur);
  return items.map(clean).filter(Boolean);
}

/** An item without any (nested) parenthetical qualifier. */
export function glossBase(item: string): string {
  let depth = 0;
  let out = "";
  for (const ch of item) {
    if (ch === "(" || ch === "（") depth++;
    else if ((ch === ")" || ch === "）") && depth > 0) depth--;
    else if (depth === 0) out += ch;
  }
  return clean(out);
}

export function checkGlossUniqueness(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const exact = new Map<string, string>(); // gloss item as shown -> first taught entry id
  const base = new Map<string, string>(); // item without qualifier -> first entry id
  const entryOf = (id: string) => ctx.bank.get(id) ?? ctx.bonus.get(id);
  // taught words in teaching order (exactly as before the decks existed)
  const taught = [...ctx.taughtIn.entries()].sort((a, b) => a[1].day - b[1].day || a[0].localeCompare(b[0])).map(([id]) => id);
  for (const id of taught) {
    const entry = ctx.bank.get(id);
    if (!entry) continue;
    const seenBase = new Set<string>();
    for (const item of new Set(glossItems(entry.item.th))) {
      const other = exact.get(item);
      if (other === undefined) exact.set(item, id);
      else {
        problems.push({
          rule: GLOSS_RULE, file: entry.file, id,
          message: `th "${entry.item.th}": the gloss item "${item}" is also a gloss item of ${other} ("${entryOf(other)?.item.th}"); the Thai->English flashcards cannot tell them apart. Rewrite one gloss to disambiguate it (e.g. add a qualifier in parentheses or a distinguishing word).`,
        });
        continue;
      }
      const b = glossBase(item);
      const nearOther = base.get(b);
      if (nearOther === undefined) base.set(b, id);
      else if (nearOther !== id && !seenBase.has(b)) {
        problems.push({
          rule: GLOSS_RULE, severity: "warning", file: entry.file, id,
          message: `near-clash: the gloss item "${item}" matches "${b}" in ${nearOther} ("${entryOf(nearOther)?.item.th}") once the parenthetical qualifiers are removed. The cards differ only by their qualifier; check that a learner can still tell them apart.`,
        });
      }
      seenBase.add(b);
    }
  }
  problems.push(...bonusGlossProblems(ctx, exact, entryOf));
  return problems;
}

/** "พ่อ ()": a bracket with nothing in it would pass as a hint and show as a blank bracket on the card. */
const EMPTY_BRACKET = /[(（]\s*[)）]/;

/**
 * The bonus decks share the review queue with the taught words, so their Thai -> English cards must differ too. A bonus
 * item may share its main text with another entry (a true synonym: dad "พ่อ (คำเรียกแบบเป็นกันเอง)" next to father "พ่อ")
 * when the bonus item carries a bracketed hint (the card shows the whole gloss, bracket included). Errors: the identical
 * item (bracket included), or a shared main text with no bracket on the bonus item. No near-clash warnings.
 */
function bonusGlossProblems(ctx: RuleContext, taughtExact: ReadonlyMap<string, string>, entryOf: (id: string) => { item: { th: string } } | undefined): Problem[] {
  const problems: Problem[] = [];
  const ids = bonusEntries(ctx).filter((b) => !ctx.taughtIn.has(b.id)).map((b) => b.id);
  const exact = new Map(taughtExact);
  const bases = new Map<string, { id: string; item: string }[]>(); // main text -> every taught or bonus item that has it
  const addBase = (item: string, id: string) => bases.set(glossBase(item), [...(bases.get(glossBase(item)) ?? []), { id, item }]);
  for (const [tid] of ctx.taughtIn) for (const item of glossItems(ctx.bank.get(tid)?.item.th ?? "")) addBase(item, tid);
  for (const id of ids) for (const item of glossItems(ctx.bonus.get(id)!.item.th)) addBase(item, id);
  for (const id of ids) {
    const entry = ctx.bonus.get(id)!;
    for (const item of new Set(glossItems(entry.item.th))) {
      if (EMPTY_BRACKET.test(item)) {
        problems.push({ rule: GLOSS_RULE, file: entry.file, id, message: `th "${entry.item.th}": the gloss item "${item}" has an empty bracket. Write the hint that tells this card apart, or remove the bracket.` });
        continue;
      }
      const other = exact.get(item);
      if (other !== undefined && other !== id) {
        problems.push({
          rule: GLOSS_RULE, file: entry.file, id,
          message: `th "${entry.item.th}": the gloss item "${item}" is also a gloss item of ${other} ("${entryOf(other)?.item.th}"); the Thai->English flashcards cannot tell them apart. Rewrite one gloss to disambiguate it (e.g. add a qualifier in parentheses or a distinguishing word).`,
        });
        continue;
      }
      exact.set(item, id);
      const b = glossBase(item);
      // another entry with the same main text but a different item (an identical item is the error above, on the later one)
      const others = [...new Set((bases.get(b) ?? []).filter((o) => o.id !== id && o.item !== item).map((o) => o.id))];
      if (others.length && b === item) {
        problems.push({
          rule: GLOSS_RULE, file: entry.file, id,
          message: `th "${entry.item.th}": the gloss item "${item}" is also the main text of ${others.map((o) => `${o} ("${entryOf(o)?.item.th}")`).join(", ")}. A bonus word may share it only with a bracket that tells the two cards apart, e.g. "พ่อ (คำเรียกแบบเป็นกันเอง)" for dad next to father "พ่อ".`,
        });
      }
    }
  }
  return problems;
}
