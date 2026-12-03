// The phrasal verbs of the vocab bank (weeks 36-37). A phrasal verb is stored like the older two-word verbs (wake up, get up): one entry,
// pos "verb", word "<verb> <particle>", the past in forms ("past": "picked up", "gave up"). Pure helpers, shared by the grammar gate
// (grammar-not-yet: a phrasal verb is gated until the day its entry is taught) and the rules of phrasal-form.ts.
//  separable   an object may stand between the verb and the particle (turn the light on, turn it on): the particle is an adverb.
//  inseparable the particle is a preposition and the object always follows it (look for it, look after them, get off the bus / get off it).
import { usageForms, type FormSource } from "./lexicon";

/** The particles a phrasal verb of the bank ends with. */
export const PARTICLES: ReadonlySet<string> = new Set(["up", "down", "on", "off", "out", "away", "back", "in", "over", "around", "for", "after"]);
/** Particles that are prepositions: the object always comes after them (look for it, look after them). */
const PREPOSITION_PARTICLES: ReadonlySet<string> = new Set(["for", "after"]);
/** Two-word verbs whose adverb-looking particle is a preposition of the object (get on / off the bus, get off it; go back to the hotel). */
export const INSEPARABLE_PHRASALS: ReadonlySet<string> = new Set(["get on", "get off", "get in", "go back", "come back", "go out", "come in"]);

export type PhrasalEntry = { id: string; word: string; particle: string; heads: ReadonlySet<string>; separable: boolean };

/** Every two-word verb entry whose second word is a particle: its head forms (turn, turns, turning, turned; gave for give up) and its particle. */
export function phrasalEntries(items: Iterable<FormSource & { id: string }>): PhrasalEntry[] {
  const out: PhrasalEntry[] = [];
  for (const item of items) {
    const ws = item.word.toLowerCase().split(/\s+/);
    if (item.pos !== "verb" || ws.length !== 2 || !PARTICLES.has(ws[1])) continue;
    const word = ws.join(" ");
    out.push({ id: item.id, word, particle: ws[1], heads: usageForms(item), separable: !PREPOSITION_PARTICLES.has(ws[1]) && !INSEPARABLE_PHRASALS.has(word) });
  }
  return out;
}

/** Word tokens of one sentence with punctuation kept as tokens ("turn it on, please" -> turn it on , please). */
export const phrasalTokens = (sentence: string): string[] => sentence.replace(/[’]/g, "'").toLowerCase().match(/[a-z]+(?:'[a-z]+)?|[,.;:!?"“”()]/g) ?? [];

export const OBJECT_PRONOUNS: ReadonlySet<string> = new Set(["it", "them", "him", "her", "me", "us", "you"]);
const DETERMINERS: ReadonlySet<string> = new Set(["the", "a", "an", "my", "your", "his", "her", "its", "our", "their", "this", "that", "these", "those", "some", "every", "all", "two", "three"]);
const BE: ReadonlySet<string> = new Set(["am", "is", "are", "was", "were", "be", "been", "being", "isn't", "aren't", "wasn't", "weren't"]);
const FRONTED = new Set(["what", "where", "which"]);
/** Words that can follow a finished clause: a conjunction, a preposition that starts an adverbial, a time word ("turn it off before dinner", "pick Leo up at five"). */
const CLAUSE_WORDS: ReadonlySet<string> = new Set(["and", "but", "or", "so", "because", "when", "before", "after", "if", "until", "while", "at", "in", "on", "from", "to", "for", "with", "by",
  "please", "again", "now", "then", "today", "tonight", "tomorrow", "yesterday", "every", "first", "quickly", "slowly", "carefully", "here", "there", "later", "soon", "too", "for", "every"]);
/** The end of the clause after a particle (or after an object): nothing, punctuation, or a word of CLAUSE_WORDS; never a noun ("put the cup on the table"). */
export const isBoundary = (w: string | undefined) => w === undefined || /^[,.;:!?"“”()]$/.test(w) || CLAUSE_WORDS.has(w);

export type PhrasalUse = { entry: PhrasalEntry; at: number; split: boolean; object: string[] };

/**
 * The uses of the bank's phrasal verbs in one sentence (tokens from phrasalTokens):
 *  - together: a head form right before its particle (turn on the light, looking for, gave up); not after be (a passive with a place:
 *    "The boxes are put on a truck") and not in a sentence that starts with what / where / which (a fronted object: "What do you put on your head?"),
 *    not before "at" (look up at the sky);
 *  - split (separable verbs only): a head form, an object (a pronoun, a name, or a determiner + one or two words), then the particle at the end of
 *    the clause (turn the light on, turn it on, please; not "put the cup on the table").
 */
export function phrasalUses(t: readonly string[], entries: readonly PhrasalEntry[], names: ReadonlySet<string> = new Set()): PhrasalUse[] {
  const out: PhrasalUse[] = [];
  const fronted = FRONTED.has(t.find((w) => /^[a-z]/.test(w)) ?? "");
  for (let i = 0; i < t.length; i++) {
    for (const entry of entries) {
      if (!entry.heads.has(t[i])) continue;
      if (t[i + 1] === entry.particle) {
        const passive = !t[i].endsWith("ing") && (BE.has(t[i - 1] ?? "") || (/^(?:not|also|just)$/.test(t[i - 1] ?? "") && BE.has(t[i - 2] ?? "")));
        if (!passive && !fronted && t[i + 2] !== "at") out.push({ entry, at: i, split: false, object: [] });
        continue;
      }
      if (!entry.separable) continue;
      for (const n of [1, 2, 3]) {
        const object = t.slice(i + 1, i + 1 + n);
        if (object.length < n || object.some((w) => !/^[a-z]/.test(w) || w === entry.particle)) break;
        const ok = n === 1 ? OBJECT_PRONOUNS.has(object[0]) || names.has(object[0]) : DETERMINERS.has(object[0]);
        if (ok && t[i + 1 + n] === entry.particle && isBoundary(t[i + 2 + n])) { out.push({ entry, at: i, split: true, object }); break; }
      }
    }
  }
  return out;
}
