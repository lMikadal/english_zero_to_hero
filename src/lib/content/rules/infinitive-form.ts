// Rule "infinitive-form" (ERROR): after "going to" and after want / need / like (wants, needed, liked ...) + "to" the verb is the base form, and
// "going to" needs a form of be before it. Wrong: "going to went", "going to goes", "wants to goes", "want to going", "going to to", "like to played";
// "I going to swim", "He going to visit" (the Thai speaker leaves out be). Looks at the word after "to" (a past, -s or -ing form or a second "to"),
// in every learner-facing English and every accepted answer. "going to the market" (a place) is not a verb and is left alone.
import type { Problem } from "../loader";
import { PROPER_NAMES } from "./allowlists";
import type { RuleContext } from "./context";
import { checkedEnglish, grammarGates } from "./grammar-not-yet";
import { tokenize } from "./lexicon";

export const INFINITIVE_FORM_RULE = "infinitive-form";
const WANT = new Set(["want", "wants", "wanted", "need", "needs", "needed", "like", "likes", "liked", "hope", "hopes", "hoped", "hate", "hates", "hated", "love", "loves", "loved"]);
const BAD_STRUCTURES = new Set(["third-person-s", "es-ending", "past-regular", "past-irregular"]);
const DETERMINERS = new Set(["my", "your", "his", "her", "our", "their", "the", "a", "an", "this", "that", "these", "those"]);
const SUBJECTS = new Set(["i", "you", "he", "she", "it", "we", "they", ...PROPER_NAMES.map((n) => n.toLowerCase())]);

export function checkInfinitiveForm(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const gate = grammarGates(ctx);
  const badForm = (w: string) => {
    const g = gate.get(w);
    return !!g && (BAD_STRUCTURES.has(g.structure) || (g.structure === "present-continuous" && w.endsWith("ing")));
  };
  const verbs = gate.get("going to + verb")?.verbs ?? new Set<string>();
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          for (const sentence of f.text.split(/(?<=[.!?])\s+/)) {
            const t = tokenize(sentence);
            const contractedBe = /['’]s\s+(?:not\s+)?going\s+to\b/i.test(sentence) || sentence.includes("___"); // "Leo's going to" is "Leo is"; a blank is the be itself
            let message: string | undefined;
            t.forEach((w, i) => {
              if (message) return;
              const goingTo = w === "going" && t[i + 1] === "to";
              const wantTo = WANT.has(w) && t[i + 1] === "to";
              if (!goingTo && !wantTo) return;
              const next = t[i + 2] ?? "";
              if (next === "to" || badForm(next)) message = `after "${w} to" the verb stays in the base form ("${next}" is not: I am going to swim, I want to swim)`;
              else if (!contractedBe && goingTo && verbs.has(next) && !t.slice(Math.max(0, i - 5), i).some((x) => ["am", "is", "are"].includes(x))) {
                const j = t[i - 1] === "not" ? i - 2 : i - 1; // "I not going to", "He not going to"
                const subject = SUBJECTS.has(t[j] ?? "") || DETERMINERS.has(t[j - 1] ?? ""); // a pronoun, a name, or "my mother"
                if (subject) message = `"going to" needs am / is / are before it ("I am going to ${next}", not "${t.slice(Math.max(0, j - 1), i).join(" ")} going to ${next}")`;
              }
            });
            if (message) problems.push({ rule: INFINITIVE_FORM_RULE, file, id: ex.id, message: `${f.field} "${sentence.trim()}": ${message}.` });
          }
        }
      }
    }
  }
  return problems;
}

/** Verbs that are also nouns ("need help", "want a swim", "like dance"): not caught by want-bare-verb. */
const NOUN_CAPABLE = new Set(["help", "rest", "answer", "hope", "hurt", "cost", "love", "dance", "swim", "call", "visit", "wait", "walk", "drink", "ride", "run", "order", "start", "stop", "turn", "smile", "laugh", "jump", "camp", "hike", "climb", "pass", "show", "try", "look", "watch", "play", "work", "study", "talk", "travel", "cook", "paint", "draw", "rain", "snow", "return", "move", "finish", "leave", "pay", "plan", "use", "carry", "hate", "need", "want", "like", "stay", "cut", "pack", "sing", "close", "open", "park"]);
export const WANT_BARE_VERB_RULE = "want-bare-verb";

/** want / need / like (hope, hate, love) + a bare verb without "to": "I want go", "She needs buy" (the Thai speaker leaves out to). */
export function checkWantBareVerb(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const bankNouns = new Set<string>();
  for (const { item } of ctx.bank.values()) if (item.pos === "noun") bankNouns.add(item.word.toLowerCase());
  const verbs = grammarGates(ctx).get("going to + verb")?.verbs ?? new Set<string>();
  const bare = (w: string) => verbs.has(w) && !NOUN_CAPABLE.has(w) && !bankNouns.has(w);
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          for (const sentence of f.text.split(/(?<=[.!?])\s+/)) {
            const t = tokenize(sentence);
            const at = t.findIndex((w, i) => WANT.has(w) && bare(t[i + 1] ?? ""));
            if (at >= 0) problems.push({ rule: WANT_BARE_VERB_RULE, file, id: ex.id, message: `${f.field} "${sentence.trim()}": after "${t[at]}" a verb needs "to" ("${t[at]} to ${t[at + 1]}": I want to go, She needs to buy).` });
          }
        }
      }
    }
  }
  return problems;
}
