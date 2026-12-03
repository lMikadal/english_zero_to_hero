// Rule "roleplay": the scripted turns of a roleplay item.
// (The schema holds the shape: 3 to 5 turns, a non-empty partner line and sample, Thai for the sample and the hint, 1 to 6
// goals. The partner lines, samples and hints are learner-visible text, so taught-words, the grammar gates and every other
// text rule read them through learner-text.ts.)
//  - error: a sample that only repeats the partner's line (case and punctuation aside): it shows the learner nothing to say.
//  - error: a sample longer than a typed reply may be (MAX_ROLEPLAY_REPLY_CHARS): the learner could not type what the app models.
//  - warning: a roleplay from day ROLEPLAY_TURNS_FROM_DAY on (phase 3) with no `turns`: the player shows "ยังไม่รองรับ".
//  - warning: more than one roleplay in a lesson (a conversation takes minutes).
// Not checked (needs meaning, docs/FINDINGS.md): that the samples together meet the goals.
import { MAX_ROLEPLAY_REPLY_CHARS } from "@/lib/answers/roleplay";
import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const ROLEPLAY_RULE = "roleplay";
export const ROLEPLAY_TURNS_FROM_DAY = 151;

const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export const ROLEPLAY_PRESUMES_RULE = "roleplay-presumes";
/** Openers that judge the previous answer (review of PR #103: "That is fun", "Great!", "I love it!" after any reply). "Nice" is mild enough to fit any answer and stays free. */
const PRESUMING_OPENER = /^\s*(?:great|good|wonderful|wow|excellent|fantastic|perfect|amazing|cool|that\s+is\s+(?:fun|great|good|wonderful|amazing)|that's\s+(?:fun|great|good|wonderful|amazing)|i\s+love\s+it)\b/i;

export function checkRoleplay(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, lesson } of ctx.lessons) {
    let seen = 0;
    for (const ex of lesson.sections.flatMap((s) => s.exercises)) {
      if (ex.type !== "roleplay") continue;
      const error = (message: string) => problems.push({ rule: ROLEPLAY_RULE, file, id: ex.id, message });
      const warn = (message: string) => problems.push({ rule: ROLEPLAY_RULE, severity: "warning", file, id: ex.id, message });
      if (++seen > 1) warn(`this is roleplay number ${seen} of the lesson: a conversation takes minutes, keep one per lesson.`);
      if (!ex.turns) {
        if (lesson.day >= ROLEPLAY_TURNS_FROM_DAY) warn(`no turns: without a scripted dialogue the learner sees "ยังไม่รองรับ" and skips this item. Add 3 to 5 turns (docs/AUTHORING_PHASE3_TYPES.md).`);
        continue;
      }
      ex.turns.forEach((turn, i) => {
        if (i >= 1 && PRESUMING_OPENER.test(turn.partner.en)) problems.push({ rule: ROLEPLAY_PRESUMES_RULE, severity: "warning", file, id: ex.id, message: `turns[${i}].partner "${turn.partner.en}" opens by judging the learner's answer, but the learner may have said anything (a problem, a "no", an answer you did not expect). Start with a neutral word that fits every answer ("Nice!", "I see.", "Thank you.") or ask the next question directly.` });
        if (bare(turn.sample.en) === bare(turn.partner.en)) error(`turns[${i}].sample ("${turn.sample.en}") only repeats the partner's line: a sample is what the learner could ANSWER.`);
        if (turn.sample.en.length > MAX_ROLEPLAY_REPLY_CHARS) error(`turns[${i}].sample is ${turn.sample.en.length} characters long: a typed reply holds at most ${MAX_ROLEPLAY_REPLY_CHARS}, so the learner could not type it. One or two short sentences.`);
      });
    }
  }
  return problems;
}
