// Rules for week 37 (phrasal verbs of the bank, see phrasal.ts). Read in every learner-facing English text and accepted answer; grammar cards are
// skipped (a card shows the mistake on purpose).
//  "phrasal-object-order"  (ERROR) a pronoun object after the particle of a separable phrasal verb: "turn on it", "pick up them", "gave up it"
//                                  -> "turn it on". Not read: inseparable verbs (look for it, look after them, get off it), her + a noun
//                                  ("picked up her bag"), a sentence that starts with what / where / which ("What did you put on it?").
//  "phrasal-object-accept" (ERROR) a typed answer (translate_th_en accept, arrange_words answer + accept) with a separable phrasal verb and a NOUN
//                                  object accepts both places of the object: "Turn on the light" and "Turn the light on". The grader does not
//                                  move words. A pronoun object has one place only (turn it on) and needs nothing.
//  "phrasal-blank"         (WARNING) a fill_blank whose blank stands right before a particle with NO object after it ("Yesterday I ___ up late."),
//                                  where two phrasal verbs taught by that day fit in the same form (woke / got up): one blank takes one answer
//                                  (PR 105, d259). An object after the particle ("I ___ off the bus") is not read: only meaning tells
//                                  took / got off apart, and the rule cannot read meaning.
// The past of an irregular phrasal verb ("gived up", "putted on") is rule "wrong-past-form" (IRREGULAR_BASES), not a rule here.
import { canonicalAnswer } from "@/lib/answers/equivalents";
import { normalizeAnswer } from "@/lib/answers/normalize";
import type { Problem } from "../loader";
import type { Exercise } from "../schema";
import { PROPER_NAMES } from "./allowlists";
import type { RuleContext } from "./context";
import { checkedEnglish } from "./grammar-not-yet";
import { isBoundary, OBJECT_PRONOUNS, phrasalEntries, phrasalTokens, phrasalUses, type PhrasalEntry } from "./phrasal";
import { regularForms } from "./lexicon";
import { thirdPersonS } from "./grammar-not-yet";

export const PHRASAL_ORDER_RULE = "phrasal-object-order";
export const PHRASAL_ACCEPT_RULE = "phrasal-object-accept";
export const PHRASAL_BLANK_RULE = "phrasal-blank";

const NAMES: ReadonlySet<string> = new Set(PROPER_NAMES.map((n) => n.toLowerCase()));
const FRONTED = new Set(["what", "where", "which"]);
const entriesOf = (ctx: RuleContext): PhrasalEntry[] => phrasalEntries([...ctx.bank.values()].map(({ item }) => item));
const sentences = (text: string) => text.split(/(?<=[.!?])\s+|\n+/).filter((x) => x.trim());

/** "turn on it": a head form, the particle of a separable entry, then an object pronoun at the end of the clause (her + a noun is a possessive). */
export function pronounAfterParticle(sentence: string, entries: readonly PhrasalEntry[]): string | undefined {
  const t = phrasalTokens(sentence);
  if (FRONTED.has(t.find((w) => /^[a-z]/.test(w)) ?? "")) return undefined;
  for (let i = 0; i + 2 < t.length; i++) {
    const e = entries.find((x) => x.separable && x.heads.has(t[i]) && t[i + 1] === x.particle);
    if (!e || !OBJECT_PRONOUNS.has(t[i + 2])) continue;
    if (t[i + 2] === "her" && !isBoundary(t[i + 3])) continue; // picked up her bag
    if (t[i + 2] === "you" && !isBoundary(t[i + 3])) continue;
    return `"${t[i]} ${t[i + 1]} ${t[i + 2]}": a pronoun goes between the verb and "${e.particle}" ("${t[i]} ${t[i + 2]} ${e.particle}"); only a noun can come after "${e.particle}" ("${t[i]} ${e.particle} the ...").`;
  }
  return undefined;
}

export function checkPhrasalOrder(ctx: RuleContext): Problem[] {
  const entries = entriesOf(ctx);
  if (entries.length === 0) return [];
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          if (f.drill) continue;
          for (const raw of sentences(f.text)) {
            const m = pronounAfterParticle(raw, entries);
            if (m) problems.push({ rule: PHRASAL_ORDER_RULE, file, id: ex.id, message: `${f.field} "${raw.trim()}": ${m}` });
          }
        }
      }
    }
  }
  for (const [id] of ctx.taughtIn) {
    const entry = ctx.bank.get(id);
    entry?.item.examples.forEach((x, i) => {
      const m = pronounAfterParticle(x.en, entries);
      if (m) problems.push({ rule: PHRASAL_ORDER_RULE, file: entry.file, id, message: `examples[${i}] "${x.en}": ${m}` });
    });
  }
  return problems;
}

const norm = (s: string) => canonicalAnswer(normalizeAnswer(s));

/** The other order of every separable phrasal verb with a noun object in one answer ("Turn on the light" <-> "Turn the light on"). */
export function phrasalVariants(answer: string, entries: readonly PhrasalEntry[]): string[] {
  const words = answer.trim().split(/\s+/);
  // one token per word plus one per trailing punctuation, with the word index of each token (-1 for punctuation)
  const toks: string[] = [], wordAt: number[] = [];
  words.forEach((w, k) => {
    const m = w.toLowerCase().replace(/[’]/g, "'").match(/^([a-z']+)([.,!?;:]*)$/);
    toks.push(m ? m[1] : w.toLowerCase()); wordAt.push(k);
    if (m?.[2]) { toks.push(m[2][0]); wordAt.push(-1); }
  });
  const bare = words.map((w) => w.toLowerCase().replace(/[.,!?;:]+$/, ""));
  const punct = (w: string) => (w.match(/[.,!?;:]+$/) ?? [""])[0];
  const out: string[] = [];
  for (const use of phrasalUses(toks, entries, NAMES)) {
    if (!use.entry.separable) continue;
    const head = wordAt[use.at];
    if (use.split) {
      if (use.object.length === 1 && OBJECT_PRONOUNS.has(use.object[0])) continue; // turn it on: one order only
      const n = use.object.length;
      const object = words.slice(head + 1, head + 1 + n);
      const particle = words[head + n + 1];
      object[n - 1] += punct(particle);
      out.push([...words.slice(0, head + 1), particle.slice(0, particle.length - punct(particle).length), ...object, ...words.slice(head + n + 2)].join(" "));
    } else {
      // together: an object of a determiner + one or two words right after the particle, ending the clause (the light, the TV, his blue bag)
      const at = head + 2;
      if (!/^(?:the|a|an|my|your|his|her|its|our|their|this|that|these|those|some)$/.test(bare[at] ?? "")) continue;
      for (const base of [2, 3]) {
        if (at + base > words.length) break;
        // two objects joined by and are one object ("take off your belt and your jacket" -> "take your belt and your jacket off")
        let n = base;
        if (!punct(words[at + base - 1]) && bare[at + base] === "and") {
          const det = /^(?:the|a|an|my|your|his|her|its|our|their|this|that|these|those|some)$/.test(bare[at + base + 1] ?? "") ? 1 : 0;
          // without a determiner after "and" the second object is one word that ends the answer, a clause or comes before please
          // ("take off your belt and jacket please"); "put down my bag and lay down" is two verbs
          for (const m of det === 1 ? [1, 2] : [1]) {
            const end = at + base + 1 + det + m;
            if (end > words.length) break;
            if (punct(words[end - 1]) || end === words.length || (det === 1 ? isBoundary(bare[end]) : bare[end] === "please")) { n = end - at; break; }
          }
        }
        const last = words[at + n - 1];
        if (!(punct(last) || at + n === words.length || isBoundary(bare[at + n]))) continue;
        const object = words.slice(at, at + n);
        object[n - 1] = last.slice(0, last.length - punct(last).length);
        out.push([...words.slice(0, head + 1), ...object, words[head + 1] + punct(last), ...words.slice(at + n)].join(" "));
        break;
      }
    }
  }
  return out;
}

function typedAnswers(ex: Exercise): string[] {
  if (ex.type === "translate_th_en") return ex.accept;
  if (ex.type === "arrange_words") return [ex.answer, ...(ex.accept ?? [])];
  return [];
}

export function checkPhrasalAccept(ctx: RuleContext): Problem[] {
  const entries = entriesOf(ctx);
  if (entries.length === 0) return [];
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        const answers = typedAnswers(ex);
        if (answers.length === 0) continue;
        const accepted = new Set(answers.map(norm));
        const missing: string[] = [];
        for (const a of answers) for (const v of phrasalVariants(a, entries)) if (!accepted.has(norm(v)) && !missing.some((m) => norm(m) === norm(v))) missing.push(v);
        if (missing.length === 0) continue;
        problems.push({
          rule: PHRASAL_ACCEPT_RULE, file, id: ex.id,
          message: `a typed answer has a phrasal verb with a noun object but not its other correct order: add ${missing.map((m) => `"${m}"`).join(", ")} to accept. A noun object can stand before or after the particle (turn on the light / turn the light on); the grader does not move words.`,
        });
      }
    }
  }
  return problems;
}

type FormClass = "base" | "s" | "ing" | "past";
/** The head form of each class (base, -s, -ing, past) of one phrasal entry: give up -> give, gives, giving, gave. */
function headForms(entry: PhrasalEntry, item: { word: string; pos: string; forms?: Record<string, string> }): Map<FormClass, string> {
  const head = entry.word.split(" ")[0];
  const out = new Map<FormClass, string>([["base", head], ["s", thirdPersonS(head)]]);
  const regular = regularForms(head, item);
  const ing = regular.find((f) => f.endsWith("ing"));
  if (ing) out.set("ing", ing);
  const listedPast = item.forms?.past?.toLowerCase().split("/")[0]?.trim().split(/\s+/)[0];
  const past = listedPast ?? regular.find((f) => f.endsWith("ed"));
  if (past) out.set("past", past);
  return out;
}

const OBJECT_START = /^(?:the|a|an|my|your|his|her|its|our|their|this|that|these|those|some|every)$/;
const objectFollows = (w: string | undefined) => w !== undefined && (OBJECT_START.test(w) || OBJECT_PRONOUNS.has(w) || NAMES.has(w));
/** True when every use of the entry in its own examples has an object (write down: "write it down", "writes down every date"): it cannot end a clause. */
function needsObject(e: PhrasalEntry, examples: readonly { en: string }[]): boolean {
  const uses = examples.flatMap((x) => { const t = phrasalTokens(x.en); return phrasalUses(t, [e], NAMES).map((u) => ({ u, t })); });
  return uses.length > 0 && uses.every(({ u, t }) => u.split || objectFollows(t[u.at + 2]));
}
/** The Thai gloss items of an entry ("ลุกจากเตียง"), parentheses removed. */
const glossItems = (th: string) => th.replace(/\([^)]*\)/g, "").split(/[,;]/).map((x) => x.trim()).filter((x) => x.length >= 3);

export function checkPhrasalBlank(ctx: RuleContext): Problem[] {
  const items = new Map([...ctx.bank.values()].map(({ item }) => [item.id, item]));
  const entries = entriesOf(ctx).map((e) => ({ e, forms: headForms(e, items.get(e.id)!), objectOnly: needsObject(e, items.get(e.id)!.examples), gloss: glossItems(items.get(e.id)!.th) }));
  if (entries.length === 0) return [];
  const problems: Problem[] = [];
  for (const { file, day, sections } of ctx.units) {
    const taught = entries.filter(({ e }) => (ctx.taughtIn.get(e.id)?.day ?? Infinity) <= day);
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "fill_blank") continue;
        const parts = ex.text.split("___");
        parts.slice(1).forEach((after, k) => {
          const answer = (ex.answer[k] ?? "").toLowerCase().trim();
          const t = phrasalTokens(after);
          const particle = t[0];
          if (!particle) return;
          const next = t[1];
          if (objectFollows(next)) return; // an object follows: only meaning tells the verbs apart
          const fitting = taught.filter(({ e }) => e.particle === particle);
          const own = fitting.find(({ forms }) => [...forms.values()].includes(answer));
          if (!own) return;
          if (own.gloss.some((g) => ex.instruction.th.includes(g))) return; // the Thai instruction names the meaning (d048: ลุกจากเตียง)
          const cls = [...own.forms.entries()].find(([, f]) => f === answer)![0];
          const others = fitting.filter((x) => x !== own && !x.objectOnly).map(({ forms }) => forms.get(cls)).filter((f): f is string => f !== undefined && f !== answer);
          if (others.length === 0) return;
          problems.push({ rule: PHRASAL_BLANK_RULE, severity: "warning", file, id: ex.id, message: `blank ${k + 1} "___ ${particle}" takes "${answer}", but ${others.map((o) => `"${o} ${particle}"`).join(", ")} is also a taught phrasal verb that fits, and a blank takes one answer. Add an object or context that leaves one verb (e.g. "___ off the bus"), or blank another word.` });
        });
      }
    }
  }
  return problems;
}

