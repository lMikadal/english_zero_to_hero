// Rule "modal-base" (ERROR): after can / can't / cannot / could / will / won't / 'll the verb is the base form: "I can swim", "She can't cook", "Can he go?".
// Never "can to swim", "she can swims", "can swimming", "can't went", "can cooked". Looks at the word right after the modal (after "not", and after
// the subject of a question "Can she ...", "What can he ...") in every learner-facing English and every accepted answer.
import type { Problem } from "../loader";
import { PROPER_NAMES } from "./allowlists";
import type { RuleContext } from "./context";
import { checkedEnglish, grammarGates } from "./grammar-not-yet";
import { tokenize } from "./lexicon";
import { markMonthMay } from "./deduction";

export const MODAL_BASE_RULE = "modal-base";
const MODALS = new Set(["can", "could", "will", "should", "must", "would", "might", "may"]);
/** Modals that are never followed by a form of be other than "be" (He might is, It may is, He must is); not can (a can is a noun). */
const NO_BE_FORM_AFTER = new Set(["might", "may", "must"]);
const BE_FORMS_AFTER_MODAL = new Set(["is", "are", "am", "was", "were"]);
/** Spellings that do not exist: a modal has no -s, -ed or -ing. */
const INVENTED_MODALS = new Set(["musts", "shoulds", "shoulded", "musted", "shoulding", "musting", "mustnt", "shouldnt", "mights", "mighted"]);
const SUBJECTS = new Set(["i", "you", "he", "she", "it", "we", "they", ...PROPER_NAMES.map((n) => n.toLowerCase())]);
const WH = new Set(["what", "where", "when", "why", "how", "who"]);
const ADVERBS = new Set(["also", "really", "never", "always", "often", "just", "only", "still", "now", "too", "even", "usually", "sometimes"]);
const BAD_STRUCTURES = new Set(["third-person-s", "es-ending", "past-regular", "past-irregular"]);

/** The wrong word after a modal in one sentence's tokens, or undefined. */
export function wrongAfterModal(tokens: string[], badForm: (w: string) => boolean): string | undefined {
  for (let i = 0; i < tokens.length; i++) {
    if (INVENTED_MODALS.has(tokens[i])) return tokens[i];
    if (!MODALS.has(tokens[i])) continue;
    let k = i + 1;
    if (tokens[k] === "not") k++;
    if (SUBJECTS.has(tokens[k] ?? "") && (i === 0 || WH.has(tokens[i - 1]))) k++;
    if (ADVERBS.has(tokens[k] ?? "")) k++;
    const w = tokens[k];
    if (w === undefined) continue;
    if (MODALS.has(w)) return w; // two modals in a row: "won't can", "will can"
    if (NO_BE_FORM_AFTER.has(tokens[i]) && BE_FORMS_AFTER_MODAL.has(w)) return w;
    if (w === "to" || (w.length > 4 && w.endsWith("ing") && badForm(w)) || badForm(w)) return w;
  }
  return undefined;
}

const MODAL_WORD = "(?:can|can't|cannot|could|will|won't|would|should|must|might|may)";
/**
 * A list of modals that names them ("Guess with must, might / may and can't", a Thai hint "ใช้ might แล้วใช้ can't") is not two modals in a row:
 * a modal followed by a comma, a slash or Thai text and then another modal is replaced by a neutral word before the check (week 38, seen twice).
 */
export function unlistModals(text: string): string {
  const list = new RegExp(`\\b${MODAL_WORD}(?=\\s*(?:[,/]|[\\u0E00-\\u0E7F][\\u0E00-\\u0E7F\\s]*)\\s*${MODAL_WORD}\\b)`, "gi");
  return text.replace(/[’]/g, "'").replace(list, "modalword");
}

export function checkModalBase(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const gate = grammarGates(ctx);
  const badForm = (w: string) => {
    const g = gate.get(w);
    return !!g && (BAD_STRUCTURES.has(g.structure) || (g.structure === "present-continuous" && w.endsWith("ing")));
  };
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          for (const sentence of f.text.split(/(?<=[.!?])\s+/)) {
            const bad = wrongAfterModal(tokenize(markMonthMay(unlistModals(sentence))), badForm);
            if (bad) problems.push({ rule: MODAL_BASE_RULE, file, id: ex.id, message: `${f.field} "${sentence.trim()}": after can / can't / could / will / should / must the verb stays in the base form ("${bad}" is not: I can swim, She can't cook, Can he go?).` });
          }
        }
      }
    }
  }
  return problems;
}

export const MODAL_DO_SUPPORT_RULE = "modal-do-support";
const DO_FORMS = new Set(["do", "does", "did"]);
const ALL_MODALS = new Set(["can", "could", "will", "would", "should", "must"]);

/** A modal right after do / does / did (also after "not" and a subject): "I don't must go", "Does he should swim?" (ERROR). */
export function checkModalDoSupport(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          for (const sentence of f.text.split(/(?<=[.!?])\s+/)) {
            const t = tokenize(sentence);
            const at = t.findIndex((w, i) => {
              if (!DO_FORMS.has(w)) return false;
              let k = i + 1;
              if (t[k] === "not") k++;
              if (SUBJECTS.has(t[k] ?? "")) k++;
              if (t[k] === "not") k++;
              return ALL_MODALS.has(t[k] ?? "");
            });
            if (at >= 0) problems.push({ rule: MODAL_DO_SUPPORT_RULE, file, id: ex.id, message: `${f.field} "${sentence.trim()}": a modal (can, will, should, must) never takes do / does / did: say "I must go", "I mustn't go", "Should I go?", not "I don't must go" / "Do I must go?".` });
          }
        }
      }
    }
  }
  return problems;
}

export const HAVE_TO_FORM_RULE = "have-to-form";
const PLURAL_SUBJECTS = new Set(["i", "you", "we", "they"]);
const SINGULAR_SUBJECTS = new Set(["he", "she", "it", ...PROPER_NAMES.map((n) => n.toLowerCase())]);
const HAVE_ADVERBS = new Set(["always", "never", "often", "usually", "sometimes", "also", "really", "just", "only", "still", "now", "too", "even"]);

/** "has to" with I / you / we / they, "have to" with he / she / it / a name, "does he has to", "must have to" (ERROR). "will have to" is fine. */
export function checkHaveToForm(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          for (const sentence of f.text.split(/(?<=[.!?])\s+/)) {
            if (sentence.includes("___")) continue; // a blank has no subject to read
            const t = tokenize(sentence);
            let why: string | undefined;
            t.forEach((w, i) => {
              if (why || (w !== "have" && w !== "has") || t[i + 1] !== "to") return;
              let k = i - 1;
              while (k >= 0 && (HAVE_ADVERBS.has(t[k]) || t[k] === "not")) k--;
              const prev = t[k] ?? "";
              if (prev === "must" || prev === "should") why = `"${prev} have to" says the duty twice: use "${prev}" or "have to"`;
              else if (w === "has" && (PLURAL_SUBJECTS.has(prev) || DO_FORMS.has(prev) || DO_FORMS.has(t[k - 1] ?? ""))) why = `"has to" goes with he / she / it (He has to go); with I / you / we / they and after do / does / did use "have to"`;
              else if (w === "have" && SINGULAR_SUBJECTS.has(prev) && !t.slice(Math.max(0, k - 3), k).some((x) => DO_FORMS.has(x) || x === "will") && t[k - 1] !== "and") why = `"have to" goes with I / you / we / they; with he / she / it or a name say "has to" (Rose has to cook)`;
            });
            if (why) problems.push({ rule: HAVE_TO_FORM_RULE, file, id: ex.id, message: `${f.field} "${sentence.trim()}": ${why}.` });
          }
        }
      }
    }
  }
  return problems;
}

export const WOULD_LIKE_FORM_RULE = "would-like-form";
const WOULD_CONTRACTED = /^(?:i|you|he|she|we|they)'d$/;

/** would like + noun or to + verb: "would like go", "would likes", "would to like", "would like swimming", "I'd like go" are errors. */
export function checkWouldLikeForm(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const verbs = new Set<string>(), nouns = new Set<string>();
  for (const { item } of ctx.bank.values()) {
    const w = item.word.toLowerCase();
    if (item.pos === "verb") verbs.add(w);
    if (item.pos === "noun" || item.pos === "adjective") nouns.add(w);
  }
  const nounForms = new Set<string>(); // every noun of the bank with its plural: "cooking lessons" is a compound, "swimming every day" is not
  for (const { item } of ctx.bank.values()) {
    if (item.pos !== "noun") continue;
    const w = item.word.toLowerCase();
    for (const f of [w, `${w}s`, `${w}es`, item.forms?.plural?.toLowerCase()]) if (f) nounForms.add(f);
  }
  for (const w of nouns) verbs.delete(w); // "play", "work", "drink": a noun too, so "would like play" is not judged
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          for (const sentence of f.text.split(/(?<=[.!?])\s+/)) {
            const t = tokenize(sentence);
            let why: string | undefined;
            t.forEach((w, i) => {
              if (why || !(w === "would" || WOULD_CONTRACTED.test(w))) return;
              let k = i + 1;
              if (t[k] === "not") k++;
              if (w === "would" && SUBJECTS.has(t[k] ?? "") && (i === 0 || WH.has(t[i - 1]))) k++;
              const x = t[k], next = t[k + 1];
              if (x === "likes" || x === "liked") why = `"would like" never changes: "would ${x}" is not English (I would like tea)`;
              else if (x === "to" && next === "like") why = `"would to like" is not English: say "would like"`;
              else if (x === "like" && next !== undefined && (verbs.has(next) || (next.length > 4 && next.endsWith("ing") && !nouns.has(next) && (t[k + 2] === undefined || !nounForms.has(t[k + 2]))))) why = `"would like" is followed by a noun or "to" + a verb ("would like tea", "would like to swim"), not by "${next}"`;
            });
            if (why) problems.push({ rule: WOULD_LIKE_FORM_RULE, file, id: ex.id, message: `${f.field} "${sentence.trim()}": ${why}.` });
          }
        }
      }
    }
  }
  return problems;
}
