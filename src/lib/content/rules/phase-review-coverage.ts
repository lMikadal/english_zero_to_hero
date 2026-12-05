// Rule "phase-review-coverage" (WARNING): the closing review days of a phase (days 148-149 for phase 2, 267-269 for phase 3, 358-363 for phase 4) are the last look at the whole phase, so their
// English must use at least one form of EVERY grammar structure the phase introduced (week 21 review: comparatives, there is / are, some / any and much / many were missing).
// A structure counts as used when a gate form of it (grammar-not-yet GRAMMAR_NOT_BEFORE and the sentence-level keys) occurs in the learner English of those days.
// Structures that have no gate form (question word order, how-questions, continuous-question) cannot be detected and are never required.
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { GRAMMAR_STRUCTURES, checkedEnglish, grammarGates, usedForms } from "./grammar-not-yet";

export const PHASE_REVIEW_COVERAGE_RULE = "phase-review-coverage";
/** The phase, the days its structures come from and the closing review days. */
export const PHASE_REVIEWS: readonly { phase: number; from: number; to: number; days: readonly number[] }[] = [
  { phase: 2, from: 61, to: 150, days: [148, 149] },
  { phase: 3, from: 151, to: 270, days: [267, 268, 269] }, // week 39: 267 tenses, 268 conditionals / passive / relatives, 269 phrasal verbs (270 is the challenge)
  { phase: 4, from: 271, to: 365, days: [358, 359, 360, 361, 362, 363] }, // week 52: 358 tenses, 359 reported speech, 360 conditionals / wish / should have, 361 linking / relatives, 362 modals / work, 363 all (364 and 365 are the challenges)
];

export function checkPhaseReviewCoverage(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const gate = grammarGates(ctx);
  for (const { phase, from, to, days } of PHASE_REVIEWS) {
    const lessons = ctx.units.filter((u) => days.includes(u.day));
    if (lessons.length === 0) continue;
    const text = lessons.flatMap((u) => u.sections.flatMap((s) => s.exercises.flatMap((ex) => checkedEnglish(ex).map((f) => f.text)))).join(" \n");
    const used = new Set<string>();
    for (const sentence of text.split(/\n/)) for (const form of usedForms(sentence, gate)) { const g = gate.get(form); if (g) used.add(g.structure); }
    const detectable = new Set([...gate.values()].map((g) => g.structure));
    const missing = Object.entries(GRAMMAR_STRUCTURES).filter(([id, s]) => s.day >= from && s.day <= to && detectable.has(id) && !used.has(id)).map(([id]) => id);
    if (missing.length > 0) problems.push({ rule: PHASE_REVIEW_COVERAGE_RULE, file: lessons[lessons.length - 1].file, severity: "warning", message: `the review days ${days.join(", ")} of phase ${phase} use no form of: ${missing.join(", ")}. The closing review must show every grammar structure of the phase at least once (one listening, reading, dictation or translate item each).` });
  }
  return problems;
}
