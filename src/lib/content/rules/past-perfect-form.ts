// Rules for weeks 39b-40 (phase 4), the classic mistakes of Thai learners. Read in every learner-facing English text and accepted answer (not grammar cards,
// whose ✗ examples show the mistakes on purpose):
//  past-perfect-form (ERROR)   had / hadn't / pronoun'd (+ adverbs) + the past form where the participle differs ("had went", "had saw", "she'd ate"), and
//                              "had been" + such a past form ("had been went"). A past form equal to the participle (left, made) is right.
//  reflexive-form    (ERROR)   hisself, theirselves, ourself are not English; "Myself" + a word at the start of a sentence is myself used as the subject.
//  there-was-plural  (WARNING) there was / wasn't + many / several / a number above one / (some / any / no / a lot of) + a plural noun of the bank: there were.
//                              A plural spelled like an uncountable noun ("news") and there will be (singular and plural alike) are fine.
import type { Problem } from "../loader";
import type { Exercise } from "../schema";
import type { RuleContext } from "./context";
import { checkedEnglish, hasPastPerfect, hasUnrealWishLead } from "./grammar-not-yet";

export const PAST_PERFECT_FORM_RULE = "past-perfect-form";
export const REFLEXIVE_FORM_RULE = "reflexive-form";
export const THERE_WAS_PLURAL_RULE = "there-was-plural";

const ADVERBS = "(?:(?:not|never|already|just|ever|also|all|only|recently)\\s+)*";
const sentencesOf = (text: string) => text.replace(/[’]/g, "'").split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);

function eachSentence(ctx: RuleContext, visit: (sentence: string, report: (rule: string, message: string, severity?: "warning") => void) => void): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises as Exercise[]) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          for (const sentence of sentencesOf(f.text)) {
            visit(sentence, (rule, message, severity) => problems.push({ rule, file, id: ex.id, ...(severity ? { severity } : {}), message: `${f.field} "${sentence}": ${message}` }));
          }
        }
      }
    }
  }
  return problems;
}

/** Past forms of the bank verbs that differ from their participle (went, saw, ate, took ...); was / were stay out (had been is right). */
function wrongPastForms(ctx: RuleContext): Map<string, string> {
  const out = new Map<string, string>();
  for (const { item } of ctx.bank.values()) {
    if (item.pos !== "verb") continue;
    const split = (v?: string) => (v ?? "").toLowerCase().split("/").map((x) => x.trim()).filter((x) => x && !/\s/.test(x));
    const pp = split(item.forms?.pastParticiple);
    if (pp.length === 0) continue;
    for (const p of split(item.forms?.past)) if (!pp.includes(p) && p !== "was" && p !== "were") out.set(p, pp[0]);
  }
  return out;
}

export function checkPastPerfectForm(ctx: RuleContext): Problem[] {
  const wrong = wrongPastForms(ctx);
  const re = new RegExp(`\\b(?:had|hadn't|i'd|you'd|he'd|she'd|it'd|we'd|they'd)\\s+${ADVERBS}(been\\s+)?([a-z]+)\\b`, "g");
  return eachSentence(ctx, (sentence, report) => {
    for (const m of sentence.toLowerCase().matchAll(re)) {
      const pp = wrong.get(m[2]);
      if (pp === undefined) continue;
      report(PAST_PERFECT_FORM_RULE, m[1]
        ? `"had been ${m[2]}" is not English: say "had ${pp}" (the past perfect) or "had been" + a participle for a passive.`
        : `after had use the past participle, not the past form "${m[2]}" (had ${pp}, not had ${m[2]}).`);
      return;
    }
  });
}

export function checkReflexiveForm(ctx: RuleContext): Problem[] {
  const WRONG: Record<string, string> = { hisself: "himself", theirselves: "themselves", theirself: "themselves", ourself: "ourselves" };
  return eachSentence(ctx, (sentence, report) => {
    const s = sentence.toLowerCase();
    const bad = Object.keys(WRONG).find((w) => new RegExp(`\\b${w}\\b`).test(s));
    if (bad) report(REFLEXIVE_FORM_RULE, `"${bad}" is not English: say "${WRONG[bad]}".`);
    else if (/^\W*myself\s+[a-z]/.test(s)) report(REFLEXIVE_FORM_RULE, `"myself" is not a subject: start with "I" ("I went ...", "I went ... by myself").`);
  });
}

const NUMBERS = "two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|hundred|\\d+";

export function checkThereWasPlural(ctx: RuleContext): Problem[] {
  const plurals = new Set<string>(), singularOrMass = new Set<string>();
  for (const { item } of ctx.bank.values()) {
    if (item.pos !== "noun") continue;
    const w = item.word.toLowerCase();
    singularOrMass.add(w);
    if (item.countability === "uncountable") continue;
    for (const p of [item.forms?.plural, /(s|x|z|ch|sh)$/.test(w) ? `${w}es` : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : `${w}s`]) if (p) plurals.add(p.toLowerCase());
  }
  return eachSentence(ctx, (sentence, report) => {
    const s = sentence.toLowerCase();
    const m = new RegExp(`\\bthere\\s+(?:was|wasn't|was\\s+not)\\s+(?:(many|several|a\\s+few|few|${NUMBERS})\\b|(?:(?:some|any|no|a\\s+lot\\s+of|lots\\s+of)\\s+)?(?:[a-z]+\\s+)?([a-z]+))`).exec(s);
    if (!m) return;
    const nounHit = m[2] !== undefined && plurals.has(m[2]) && !singularOrMass.has(m[2]);
    const next = m[0].split(/\s+/);
    const adjNounHit = !nounHit && next.length >= 4 && plurals.has(next[next.length - 2]) && !singularOrMass.has(next[next.length - 2]);
    if (m[1] !== undefined || nounHit || adjNounHit) report(THERE_WAS_PLURAL_RULE, `"there was" goes with one thing or an uncountable noun; with a plural say "there were" (There were many people).`, "warning");
  });
}

export const LONE_PAST_PERFECT_RULE = "lone-past-perfect";
const STRONG_ANCHOR = /\b(?:before|after|by\s+the\s+time|when|already|until|realised|realized|realise|realize)\b/;
const ANCHOR = new RegExp(`${STRONG_ANCHOR.source}|\\b(?:previous|earlier|ago)\\b`);
const PRESENT_BE_HAVE = /\b(?:am|is|are|has|have|isn't|aren't|hasn't|haven't)\b|'(?:m|re|s|ve)\b/;

/**
 * "lone-past-perfect" (WARNING, review PR 110): had / 'd + participle in a dictation, an arrange_words answer, a listening or reading text with nothing earlier
 * to refer to: no before / after / by the time / when / already / realised / previous / earlier / ago and no past-simple verb in the same or the previous
 * sentence; or right after a present-tense sentence ("He has a small injury. He had fallen ...") without a strong anchor (before ... realised) of its own.
 * The past simple is the natural form there ("The old tree survived the storm"). Narrow on purpose: any past verb in the previous sentence counts as a frame.
 */
export function checkLonePastPerfect(ctx: RuleContext): Problem[] {
  const participles = new Set<string>(["been", "gone"]), pasts = new Set<string>(["was", "were", "did", "had"]), bases = new Set<string>();
  for (const { item } of ctx.bank.values()) {
    if (item.pos !== "verb") continue;
    const split = (v?: string) => (v ?? "").toLowerCase().split("/").map((x) => x.trim().split(/\s+/)[0]).filter(Boolean);
    bases.add(item.word.toLowerCase().split(/\s+/)[0]);
    for (const p of split(item.forms?.pastParticiple)) participles.add(p);
    for (const p of split(item.forms?.past)) pasts.add(p);
    if (!item.forms?.past) pasts.add(`${item.word.toLowerCase()}${item.word.endsWith("e") ? "d" : "ed"}`);
    if (!item.forms?.pastParticiple) participles.add(`${item.word.toLowerCase()}${item.word.endsWith("e") ? "d" : "ed"}`);
  }
  const hasPast = (s: string) => (s.match(/[a-z']+/g) ?? []).some((w) => pasts.has(w) && w !== "had");
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises as Exercise[]) {
        const texts = ex.type === "dictation" ? [ex.audioText] : ex.type === "arrange_words" ? [ex.answer] : ex.type === "listen_choose" ? [ex.audioText] : ex.type === "read_passage" ? [ex.text] : [];
        for (const text of texts) {
          const sents = sentencesOf(text).map((x) => x.replace(/^[A-Z][A-Za-z' ]{0,20}:\s*/, "").toLowerCase());
          sents.forEach((s, i) => {
            if (!hasPastPerfect(s, participles, bases)) return;
            // the if clause of a third conditional (week 46: If she had taken her phone, she wouldn't have missed it) is not a narrative past perfect
            if (/\bif\b/.test(s) && /\bwould(?:n't)?\b|'d\s+have\b|\bwould(?:n't)?'ve\b/.test(s)) return;
            // wish / If only + had + participle (week 47: I wish I had never started smoking) is a regret, not a narrative past perfect
            if (hasUnrealWishLead(s)) return;
            const prev = sents[i - 1] ?? "";
            const presentBefore = prev !== "" && PRESENT_BE_HAVE.test(prev) && !hasPast(prev) && !STRONG_ANCHOR.test(s);
            const anchored = ANCHOR.test(s) || ANCHOR.test(prev) || hasPast(s.replace(/\b(?:had|'d)\s+(?:[a-z]+\s+)?[a-z]+/g, "")) || hasPast(prev);
            if (anchored && !presentBefore) return;
            problems.push({ rule: LONE_PAST_PERFECT_RULE, file, id: ex.id, severity: "warning", message: `"${sentencesOf(text)[i]}": the past perfect needs an earlier past to refer to (before / after / by the time / when / already / realised, or a past-simple sentence before it). With nothing earlier, or right after a present-tense sentence, use the past simple ("He fell in the previous match").` });
          });
        }
      }
    }
  }
  return problems;
}
