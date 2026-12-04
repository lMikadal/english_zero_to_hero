// Two rules from the review of PR #106 (days 260-270):
//  before-speaking-order (WARNING): an instruction that says "ก่อนพูด" (before you speak) in a section that comes AFTER the speaking section of the same
//    lesson (sections always run pronunciation, listening, speaking, reading, writing): the learner has already spoken. Say "ที่คุณเพิ่งเล่า" instead,
//    or move the item. (A hint that the learner may plan notes before speaking, inside the speaking section, is fine.)
//  asleep-sleeping-accept (WARNING): a translate_th_en whose Thai has หลับอยู่ and whose accept has "asleep" must also accept "sleeping"
//    (หลับอยู่ = is asleep = is sleeping).
import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const BEFORE_SPEAKING_ORDER_RULE = "before-speaking-order";
export const ASLEEP_SLEEPING_ACCEPT_RULE = "asleep-sleeping-accept";

export function checkBeforeSpeakingOrder(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    const speakingAt = sections.findIndex((s) => s.skill === "speaking");
    if (speakingAt < 0) continue;
    sections.forEach((section, i) => {
      if (i <= speakingAt) return;
      for (const ex of section.exercises) {
        if (ex.instruction.th.includes("ก่อนพูด")) problems.push({ rule: BEFORE_SPEAKING_ORDER_RULE, file, id: ex.id, severity: "warning", message: `instruction "${ex.instruction.th}" says ก่อนพูด (before speaking), but this ${section.skill} item comes after the speaking section. Say what the learner just told (ที่คุณเพิ่งเล่า), or move the item before speaking.` });
      }
    });
  }
  return problems;
}

export function checkAsleepSleepingAccept(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) for (const section of sections) for (const ex of section.exercises) {
    if (ex.type !== "translate_th_en" || !ex.th.includes("หลับอยู่")) continue;
    if (ex.accept.some((a) => /\basleep\b/i.test(a)) && !ex.accept.some((a) => /\bsleeping\b/i.test(a))) problems.push({ rule: ASLEEP_SLEEPING_ACCEPT_RULE, file, id: ex.id, severity: "warning", message: `"${ex.th}": หลับอยู่ is both "is asleep" and "is sleeping", but no accepted answer has "sleeping". Add the "sleeping" form of each accepted sentence.` });
  }
  return problems;
}
