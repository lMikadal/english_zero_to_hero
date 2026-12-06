// Rules for the present perfect (phase 3), the classic mistakes of Thai learners:
//  present-perfect-time (ERROR)   a finished-time word with have / has + participle: "I have seen him yesterday", "last week", "in 2020", "two days ago", "When have you ...?"
//  present-perfect-form (ERROR)   the past form instead of the participle where they differ ("I have went / saw / ate"), has / have agreement ("I has been", "She have visited"),
//                                 "ever" in a positive statement ("I have ever been"), a double negative ("have not never"), "yet" in a positive statement, and "Did you ever ...?" as a
//                                 model answer (it is US-informal: allowed only as an extra accept, never taught)
//  been-gone-person (WARNING)     "I / we have gone to ...": gone says the person is still there; for a visit that is over (an experience) the speaker uses been
// Read in every learner-facing English text and accepted answer (not grammar cards).
import type { Problem } from "../loader";
import { PROPER_NAMES } from "./allowlists";
import type { RuleContext } from "./context";
import { checkedEnglish, isExtraAccept } from "./grammar-not-yet";
import { surfaceForms, tokenize } from "./lexicon";

export const PRESENT_PERFECT_TIME_RULE = "present-perfect-time";
export const PRESENT_PERFECT_FORM_RULE = "present-perfect-form";
export const BEEN_GONE_PERSON_RULE = "been-gone-person";
export const FINISHED_TIME_REPLY_RULE = "finished-time-reply";
export const IN_THIS_PERIOD_RULE = "in-this-period";
const PAST_QUESTION = /\b(?:did|was|were)\b/i;
const FINISHED_WORD = /\b(?:yesterday|ago|last\s+\w+|on\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|in\s+(?:19|20)\d\d)\b/i;
const ADVERBS = new Set(["not", "never", "already", "just", "ever", "also", "always", "still", "really", "yet"]);
const SINGULAR = new Set(["he", "she", "it", ...PROPER_NAMES.map((n) => n.toLowerCase())]);
const PLURAL = new Set(["i", "you", "we", "they"]);
/** The start of a reported clause after a reporting verb (+ up to two words: an object, a time): "Yesterday my students asked me | what I have learned".
 *  A finished time of the reporting verb is not the time of a present perfect in the reported clause (d363-write-04). "that" / "if" start a clause only before a
 *  subject (that she, if Leo, that the shop): "I have said that last week" keeps "that" as a pronoun and stays one clause (review of PR 131). */
const CLAUSE_SUBJECT = String.raw`(?:I|i|you|he|she|it|we|they|there|[A-Z][a-z]+|(?:the|a|an|my|your|his|her|its|our|their|this|these|those|some|every|no)\s+[\w']+)\b`;
const REPORTED_CLAUSE = new RegExp(String.raw`(?<=\b(?:ask|asks|asked|tell|tells|told|say|says|said|wonder|wonders|wondered|know)\b(?:\s+(?!(?:what|where|when|why|how|who|whether|if|that)\b)[\w']+){0,2})\s+(?=(?:what|where|when|why|how|who|whether)\b|(?:that|if)\s+${CLAUSE_SUBJECT})`);
const SUPERLATIVE_OR_FIRST = /\b(?:best|worst|biggest|most|first|only|\w+est|never|not|if)\b/i;

export function checkPresentPerfectForm(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const participles = new Set<string>(["been", "gone"]);
  const wrongPast = new Set<string>(); // past forms that differ from the participle
  for (const { item } of ctx.bank.values()) {
    if (item.pos !== "verb") continue;
    const pp = item.forms?.pastParticiple?.toLowerCase().split("/").map((x) => x.trim()) ?? [];
    for (const x of pp) participles.add(x);
    const past = item.forms?.past?.toLowerCase().split("/").map((x) => x.trim()) ?? [];
    for (const x of past) if (!pp.includes(x)) wrongPast.add(x);
    if (pp.length === 0) for (const f of surfaceForms(item)) if (/ed$/.test(f) && f !== item.word.toLowerCase()) participles.add(f);
  }
  wrongPast.delete("was"); wrongPast.delete("were");
  for (const n of PROPER_NAMES) wrongPast.delete(n.toLowerCase()); // "Has Rose ever ridden ...?": Rose the person, not the past of rise
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          // a question in the past about a finished time ("Where were you on Saturday?") is answered in the past simple, not the present perfect
          const turns = f.text.split(/(?<=[.!?])\s+|\n+/).map((x) => x.replace(/^\s*[A-Z][a-z]+:\s*/, "").trim());
          turns.forEach((q, qi) => {
            const reply = turns[qi + 1];
            if (!reply || !q.endsWith("?") || !PAST_QUESTION.test(q) || !FINISHED_WORD.test(q)) return;
            const rt = tokenize(reply);
            const hasPerfect = rt.some((w, i) => (w === "have" || w === "has") && participles.has(rt[i + 1] === "never" || rt[i + 1] === "already" || rt[i + 1] === "just" ? (rt[i + 2] ?? "") : (rt[i + 1] ?? "")) && !rt.includes("never"));
            if (hasPerfect) problems.push({ rule: FINISHED_TIME_REPLY_RULE, file, id: ex.id, severity: "warning", message: `${f.field}: the question "${q}" is about a finished time, so the reply "${reply}" should be in the past simple ("I was at the stadium"), not the present perfect.` });
          });
          for (const sentence of f.text.split(/(?<=[.!?])\s+|\n+/)) {
            if (sentence.includes("___")) continue;
            const t = tokenize(sentence);
            const question = /\?\s*$/.test(sentence.trim());
            const add = (rule: string, message: string, severity?: "warning") => problems.push({ rule, file, id: ex.id, ...(severity ? { severity } : {}), message: `${f.field} "${sentence.trim()}": ${message}` });
            const MODAL_BEFORE = ["do", "does", "did", "will", "would", "should", "must", "can", "could", "might", "may", "wouldn't", "shouldn't", "couldn't", "mustn't", "won't", "can't", "not", "would've"];
            // a perfect modal question puts the subject between the modal and have (week 48: "Why can't it have been ...?", "Could he have seen it?")
            const hv = t.flatMap((w, i) => ((w === "have" || w === "has") && t[i - 1] !== "to" && !MODAL_BEFORE.includes(t[i - 1] ?? "") && !(question && t.slice(Math.max(0, i - 3), i - 1).some((x) => x !== "not" && MODAL_BEFORE.includes(x))) ? [i] : []));
            let perfect = false;
            for (const i of hv) {
              let j = i + 1;
              while (ADVERBS.has(t[j] ?? "")) j++;
              if (question && i === 0) { // "Have you ever been ...?": the participle follows the subject
                j = i + 2;
                while (ADVERBS.has(t[j] ?? "")) j++;
              }
              const w = t[j] ?? "";
              if (wrongPast.has(w)) { perfect = true; add(PRESENT_PERFECT_FORM_RULE, `after have / has use the participle, not the past form "${w}" (I have gone / seen / eaten, not went / saw / ate).`); }
              else if (participles.has(w)) {
                perfect = true;
                const prev = t[i - 1] ?? "";
                if (t[i] === "has" && PLURAL.has(prev)) add(PRESENT_PERFECT_FORM_RULE, `"has" goes with he / she / it or a name; with I / you / we / they say "have".`);
                if (t[i] === "have" && SINGULAR.has(prev)) add(PRESENT_PERFECT_FORM_RULE, `"have" goes with I / you / we / they; with he / she / it or a name say "has".`);
                if (w === "gone" && (PLURAL.has(prev) && prev !== "they" || (question && i === 0 && ["you", "i", "we"].includes(t[i + 1] ?? "")))) add(BEEN_GONE_PERSON_RULE, `"I / we have gone to" says the speaker is still there; for a visit that is over say "have been to" ("I have been to Japan").`, "warning");
              }
            }
            if (perfect && /\bin this (?:decade|week|month|year|century|morning|afternoon)\b/i.test(sentence)) add(IN_THIS_PERIOD_RULE, `with the present perfect say "This decade the town has built ..." / "She has eaten rice this week" (no "in"): "in this decade" is not the natural order here.`, "warning");
            const whenQuestion = t[0] === "when" && (t[1] === "have" || t[1] === "has");
            if (perfect || whenQuestion) {
              // only the clause(s) with have / has count: "My cousin graduated two years ago and he has worked there since November" is fine
              const perfectClauses = sentence.split(/,|;|\band\b|\bbut\b|\bthen\b/i).flatMap((c) => c.split(REPORTED_CLAUSE)).filter((c) => /\b(?:have|has)\b|'ve\b/i.test(c)).join(" . ") || sentence;
              const time = /\b(?:yesterday|ago)\b/i.test(perfectClauses) || /(?<!\bsince\s)\blast\s+(?:week|month|year|night|monday|tuesday|wednesday|thursday|friday|saturday|sunday|december|summer|time)\b/i.test(perfectClauses) || /\bin\s+(?:19|20)\d\d\b/.test(perfectClauses) || whenQuestion;
              if (time) add(PRESENT_PERFECT_TIME_RULE, `the present perfect does not go with a finished time ("yesterday", "last week", "in 2020", "two days ago", "When ...?"): use the past simple ("I saw him yesterday").`);
              if (!question && hv.some((i) => t[i + 1] === "ever") && !SUPERLATIVE_OR_FIRST.test(sentence)) add(PRESENT_PERFECT_FORM_RULE, `"ever" belongs in questions ("Have you ever ...?") and after a superlative ("the best food I have ever eaten"): in a statement say "never" ("I have never been").`);
              if (sentence.split(/,|;|\band\b/i).some((clause) => { const c = tokenize(clause); return c.includes("never") && (c.includes("not") || /n.t\b/.test(clause)); })) add(PRESENT_PERFECT_FORM_RULE, `"never" already says no: not "have not never" (I have never been / I have not been).`);
              if (!question && t.includes("yet") && !t.includes("not") && !t.includes("never") && !t.includes("no")) add(PRESENT_PERFECT_FORM_RULE, `"yet" goes in questions and negatives ("I have not eaten yet"); in a statement say "already".`);
            }
            if (t.includes("did") && t.includes("ever") && t.indexOf("did") < t.indexOf("ever") && !isExtraAccept(ex, f.field)) add(PRESENT_PERFECT_FORM_RULE, `"Did you ever ...?" is informal US English: the course teaches "Have you ever ...?" (an extra accepted answer may use it).`);
          }
        }
      }
    }
  }
  return problems;
}
