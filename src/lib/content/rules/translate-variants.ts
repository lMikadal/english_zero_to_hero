// Two rules on the accepted answers of translate_th_en (WARNINGS), both about English that the Thai does not decide:
//  - "time-of-day-accept": a Thai clock time (…โมง, …นาฬิกา) is "at nine" and "at nine o'clock" in English: both must be accepted.
//  - "possessive-accept": "her / his / their / its + noun" in the model answer when the Thai has no ของ… (the Thai just says "sold the car"): an accept with
//    "the / a + noun" must exist. my / our / your are left out on purpose (a Thai speaker's own things are "my" in English too, and the false positives were all of them).
import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const TIME_OF_DAY_ACCEPT_RULE = "time-of-day-accept";
export const POSSESSIVE_ACCEPT_RULE = "possessive-accept";
const NUM = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve";
const norm = (s: string) => s.replace(/[’‘ʼ´`]/g, "'");

export function checkTimeOfDayAccept(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en" || !/โมง|นาฬิกา/.test(ex.th) || /ครึ่ง/.test(ex.th)) continue;
        const m = new RegExp(String.raw`\bat (${NUM})\b`, "i").exec(norm(ex.accept[0]));
        if (!m) continue;
        const word = m[1].toLowerCase();
        const all = ex.accept.map((a) => norm(a).toLowerCase());
        const withO = all.some((a) => new RegExp(String.raw`\bat ${word} o'clock\b`).test(a));
        const without = all.some((a) => new RegExp(String.raw`\bat ${word}\b(?! o'clock)`).test(a));
        if (withO && without) continue;
        problems.push({ rule: TIME_OF_DAY_ACCEPT_RULE, file, id: ex.id, severity: "warning", message: `the Thai clock time "${ex.th}" is "at ${word}" and "at ${word} o'clock" in English, but accept has ${withO ? "only the o'clock form" : "only the form without o'clock"}. Accept both.` });
      }
    }
  }
  return problems;
}

export function checkPossessiveAccept(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en" || ex.th.includes("ของ")) continue;
        const m = /\b(his|her|their|its)\s+([a-z]+)/i.exec(ex.accept[0]);
        if (!m) continue;
        const noun = m[2].toLowerCase();
        if (ex.accept.some((a) => new RegExp(String.raw`\b(the|a|an)\s+${noun}\b`, "i").test(a))) continue;
        problems.push({ rule: POSSESSIVE_ACCEPT_RULE, file, id: ex.id, severity: "warning", message: `the model answer "${ex.accept[0]}" says "${m[1]} ${noun}" but the Thai "${ex.th}" has no ของ…: "the ${noun}" is just as right. Add an accepted answer with "the ${noun}".` });
      }
    }
  }
  return problems;
}
