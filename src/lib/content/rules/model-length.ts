// Rules from the review of PR 114 (weeks 41-42).
//  "model-length"        (WARNING) a free_write prompt that names a word range ("(40-50 words)", "40–50 words") and a read_passage of the same lesson
//                                  outside that range: the model note the learner copies the shape of breaks its own task (d294 first draft: 53 words).
//  "card-planning-note"  (WARNING) the Thai body of a grammar_note or an idiom box with the writer's bookkeeping ("ค้างจาก ...", "สัปดาห์ 40"): the learner
//                                  sees it, and the course never shows week numbers in a card body. Also a week number ("Week 3 review", "ทบทวนสัปดาห์ที่ 3")
//                                  in the learner-facing frame of a lesson or checkpoint: title, objectives, section titles, instructions, card titles.
//                                  The app shows days and phases, never weeks. Time phrases (next week, two weeks, สัปดาห์หน้า) are not numbers.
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

const WEEK_NUMBER = /สัปดาห์\s*(?:ที่\s*)?[0-9๐-๙]|\bweeks?\s*\d/i;
const PLANNING = new RegExp(`ค้างจาก|${WEEK_NUMBER.source}`, "i");
type Bilingual = { en?: string; th: string };

export function checkCardPlanningNote(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections, doc } of ctx.units) {
    const week = (field: string, text: string, id?: string) => {
      if (WEEK_NUMBER.test(text)) problems.push({ rule: CARD_PLANNING_NOTE_RULE, file, ...(id ? { id } : {}), severity: "warning", message: `${field} "${text.slice(0, 80)}" has a week number, but the app never shows weeks to the learner (only days and phases). Say what it covers instead ("Review: family and home" / "ทบทวน: ครอบครัวและบ้าน").` });
    };
    // one warning per { en, th } pair: the two halves are fixed together
    const both = (field: string, b: Bilingual, id?: string) => week(field, [b.en, b.th].filter(Boolean).join(" / "), id);
    both("title", doc.title);
    if ("objectives" in doc) doc.objectives.forEach((o, i) => both(`objectives[${i}]`, o));
    sections.forEach((section, si) => {
      both(`sections[${si}].title`, section.title);
      for (const ex of section.exercises) {
        both("instruction", ex.instruction, ex.id);
        if (ex.type !== "grammar_note") continue;
        week("titleTh", ex.titleTh, ex.id);
        if (PLANNING.test(ex.bodyTh)) problems.push({ rule: CARD_PLANNING_NOTE_RULE, file, id: ex.id, severity: "warning", message: `bodyTh "${ex.bodyTh.slice(0, 80)}" has a planning note ("ค้างจาก ..." or a week number) that the learner would see. Keep the writer's bookkeeping in docs/, not in the card.` });
      }
    });
  }
  return problems;
}
