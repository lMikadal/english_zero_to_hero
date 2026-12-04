// Rules for question word order (week 20), the typical Thai-learner errors:
//  question-word-order (ERROR): "Where you live?", "What you are doing?", "Why you didn't come?", "How long you stay?", "What time you wake up?": a sentence that starts with a
//    question word and has the subject (pronoun or name) BEFORE any do / does / did / be / modal. The right order is QW + auxiliary + subject. Subject questions
//    ("Who lives here?", "Who is that?") have no pronoun subject and pass. A leading "Name:" label is ignored; an accepted answer without "?" is read as a question too.
//    Embedded questions ("I know where you live") do not start with a question word, so they are never read here (they stay legal if they appear).
//  subject-question (ERROR): who / what / which + do / does / did + a bare verb with no subject between ("Who does live here?", "What did happen?"): the answer is the subject, so no auxiliary.
import type { Problem } from "../loader";
import { PROPER_NAMES } from "./allowlists";
import type { RuleContext } from "./context";
import { IRREGULAR_PAST, checkedEnglish } from "./grammar-not-yet";
import { tokenize } from "./lexicon";

export const QUESTION_WORD_ORDER_RULE = "question-word-order";
export const SUBJECT_QUESTION_RULE = "subject-question";
const QW = new Set(["what", "where", "when", "why", "how", "which", "whose", "who"]);
const AUX = new Set(["do", "does", "did", "is", "are", "am", "was", "were", "can", "could", "will", "would", "should", "must", "might", "may", "have", "has", "had"]);
const PREPOSITIONS = new Set(["of", "in", "on", "at", "to", "for", "with", "from", "by", "near"]); // "Which part of the word is stronger?": the noun phrase after a preposition is not the subject
const DETERMINERS = new Set(["the", "my", "your", "his", "her", "our", "their", "this", "that", "these", "those"]);
const MAIN_CLAUSE_DETERMINERS = new Set([...DETERMINERS, "a", "an"]); // only for the when-clause exception: "What a nice day!" must not read "a" as a subject
const PAST_FORMS: ReadonlySet<string> = new Set(IRREGULAR_PAST);
/** Words that can start a main clause after a when-clause (week 40). */
const MAIN_START = new Set(["the", "my", "your", "his", "her", "our", "their", "everyone", "everybody", "nobody", "someone", "i", "you", "he", "she", "we", "they", "it", ...PROPER_NAMES.map((n) => n.toLowerCase())]);
const SUBJECTS = new Set(["i", "you", "he", "she", "we", "they", "it", ...PROPER_NAMES.map((n) => n.toLowerCase())]);

const stripLabel = (s: string) => s.replace(/^\s*[A-Z][A-Za-z']*(?:\s[A-Za-z]+)?:\s*/, "");

function* questionSentences(ctx: RuleContext) {
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          for (const raw of f.text.split(/(?<=[.!?])\s+|\n+/)) {
            const sentence = stripLabel(raw.trim());
            if (!sentence) continue;
            const isQuestion = /\?\s*$/.test(sentence) || f.field.startsWith("accept") || f.field === "answer";
            let t = tokenize(sentence);
            while (t[0] === "and" || t[0] === "but") t = t.slice(1);
            yield { file, id: ex.id, field: f.field, sentence, t, isQuestion };
          }
        }
      }
    }
  }
}

/** Every bank verb with its -s / -es / -ed / -ing forms and the listed forms (past ...): a question word followed by one of them is a subject question. */
function verbForms(ctx: RuleContext): Set<string> {
  const out = new Set<string>();
  for (const { item } of ctx.bank.values()) {
    if (item.pos !== "verb") continue;
    const w = item.word.toLowerCase().split(/\s+/)[0];
    for (const f of [w, `${w}s`, `${w}es`, `${w}ed`, `${w}d`, `${w}ing`, /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : "", ...Object.values(item.forms ?? {}).flatMap((v) => v.toLowerCase().split("/").map((x) => x.trim()))]) if (f) out.add(f);
  }
  return out;
}

export function checkQuestionOrder(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const forms = verbForms(ctx);
  for (const { file, id, field, sentence, t, isQuestion } of questionSentences(ctx)) {
    if (!isQuestion || !QW.has(t[0] ?? "") || sentence.includes("___") || t[1] === "about") continue; // "What about you and Leo?", "How about Leo and Ann?"
    for (let k = 1; k <= 4 && k < t.length; k++) {
      if (AUX.has(t[k]) || forms.has(t[k]) || PREPOSITIONS.has(t[k])) break; // QW + auxiliary + subject: right; QW + verb: a subject question
      if (SUBJECTS.has(t[k]) || DETERMINERS.has(t[k])) { // a pronoun, a name or a noun phrase ("Where the market is?", "Where your bag is?")
        // "When the phone rang I was cooking", "When Tom found a box he was walking": a when-clause followed by a main clause (a later subject right
        // after a verb, or right before a helper / a verb) is a statement, not a question
        if (t[0] === "when" && /,/.test(sentence)) break; // "When the light is red, don't cross the road": a fronted when-clause with its comma is a statement
        if (t[0] === "when" && t.slice(k + 1).some((w, j, arr) => j > 0 && SUBJECTS.has(w) && (forms.has(arr[j - 1]) || AUX.has(arr[j + 1] ?? "") || forms.has(arr[j + 1] ?? "")))) break;
        // "When Leo was sleeping the alarm rang": the main clause may also start with a determiner right after a verb form, as long as a verb or a helper
        // follows it ("When you saw the man" has none) and the sentence is not written as a question ("When you saw the man?")
        if (t[0] === "when" && !sentence.includes("?") && t.slice(k + 1).some((w, j, arr) => j > 0 && MAIN_CLAUSE_DETERMINERS.has(w) && forms.has(arr[j - 1]) && arr.slice(j + 1).some((x) => forms.has(x) || AUX.has(x)))) break;
        // "When we arrived at the hotel the restaurant had closed", "When the firefighters arrived yesterday everyone had left" (week 40): a place or time phrase
        // ends the when-clause, then a subject (not right after a preposition or a determiner) with a helper or a verb within three words
        if (t[0] === "when" && !sentence.includes("?")) {
          const verbAt = t.findIndex((w, i) => i > k && (forms.has(w) || AUX.has(w) || PAST_FORMS.has(w))); // "got" has no verb entry of its own (get up, get on)
          if (verbAt > 0 && t.some((w, j) => j > verbAt + 1 && MAIN_START.has(w) && !PREPOSITIONS.has(t[j - 1]) && !MAIN_CLAUSE_DETERMINERS.has(t[j - 1]) && t.slice(j + 1, j + 4).some((x) => AUX.has(x) || forms.has(x)))) break;
        }
        if (t[k + 1] !== undefined) problems.push({ rule: QUESTION_WORD_ORDER_RULE, file, id, message: `${field} "${sentence}": after a question word the helper (do / does / did / is / are) comes BEFORE the subject: "Where do you live?", "What are you doing?", not "Where you live?".` });
        break;
      }
    }
  }
  return problems;
}

export function checkSubjectQuestion(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const verbs = new Set<string>(), nouns = new Set<string>();
  for (const { item } of ctx.bank.values()) {
    const w = item.word.toLowerCase();
    if (item.pos === "verb") verbs.add(w);
    if (item.pos === "noun") nouns.add(w);
  }
  for (const w of nouns) verbs.delete(w);
  for (const { file, id, field, sentence, t, isQuestion } of questionSentences(ctx)) {
    if (!isQuestion || !["who", "what", "which"].includes(t[0] ?? "")) continue;
    let k = 1;
    if (t[0] === "which" && t[k] !== undefined && !AUX.has(t[k])) k++; // "Which student does come?"
    if (["do", "does", "did"].includes(t[k] ?? "") && verbs.has(t[k + 1] ?? "")) problems.push({ rule: SUBJECT_QUESTION_RULE, file, id, message: `${field} "${sentence}": when who / what / which is the subject there is no do / does / did: "Who lives here?", "What happened?".` });
  }
  return problems;
}
