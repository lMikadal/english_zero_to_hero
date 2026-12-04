// Rules from the review of PR 114 (weeks 41-42).
//  "model-length"        (WARNING) a free_write prompt that names a word range ("(40-50 words)", "40–50 words") and a read_passage of the same lesson
//                                  outside that range: the model note the learner copies the shape of breaks its own task (d294 first draft: 53 words).
//  "card-planning-note"  (WARNING) the Thai body of a grammar_note or an idiom box with the writer's bookkeeping ("ค้างจาก ...", "สัปดาห์ 40"): the learner
//                                  sees it, and the course never shows week numbers in a card body.
import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const MODEL_LENGTH_RULE = "model-length";
export const CARD_PLANNING_NOTE_RULE = "card-planning-note";

export const wordCount = (text: string): number => (text.match(/[A-Za-z0-9]+(?:['’][A-Za-z]+)*/g) ?? []).length;
const RANGE = /(\d+)\s*[-–]\s*(\d+)\s+words\b/i;

export function checkModelLength(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    const exs = sections.flatMap((s) => s.exercises);
    for (const fw of exs) {
      if (fw.type !== "free_write") continue;
      const m = RANGE.exec(fw.prompt);
      if (!m) continue;
      const lo = Number(m[1]), hi = Number(m[2]);
      for (const ex of exs) {
        if (ex.type !== "read_passage") continue;
        const n = wordCount(ex.text);
        if (n < lo || n > hi) problems.push({ rule: MODEL_LENGTH_RULE, file, id: ex.id, severity: "warning", message: `text has ${n} words, but the free_write ${fw.id} asks for ${lo}-${hi} words; a model the learner follows should fit the task. Cut or extend the text (or change the range).` });
      }
    }
  }
  return problems;
}

const PLANNING = /ค้างจาก|สัปดาห์\s*\d/;

export function checkCardPlanningNote(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "grammar_note" || !PLANNING.test(ex.bodyTh)) continue;
        problems.push({ rule: CARD_PLANNING_NOTE_RULE, file, id: ex.id, severity: "warning", message: `bodyTh "${ex.bodyTh.slice(0, 80)}" has a planning note ("ค้างจาก ..." or a week number) that the learner would see. Keep the writer's bookkeeping in docs/, not in the card.` });
      }
    }
  }
  return problems;
}
