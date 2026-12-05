// Two rules on the accepted answers of translate_th_en (WARNINGS), both about English that the Thai does not decide:
//  - "time-of-day-accept": a Thai clock time (…โมง, …นาฬิกา) is "at nine" and "at nine o'clock" in English: both must be accepted.
//  - "possessive-accept": "her / his / their / its + noun" in the model answer when the Thai has no ของ… (the Thai just says "sold the car"): an accept with
//    "the / a + noun" must exist. my / our / your are left out on purpose (a Thai speaker's own things are "my" in English too, and the false positives were all of them).
import type { Problem } from "../loader";
import type { RuleContext } from "./context";
import { BODY_PARTS } from "./regret-form";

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
        // one's own body part after injure / hurt / break / cut keeps the possessive (review PR 123: "Nan injured the ankle" is wrong)
        if (BODY_PARTS.includes(noun.replace(/s$/, "")) && /\b(?:injure[ds]?|hurts?|break|breaks|broke|broken|cuts?)\s+$/i.test(ex.accept[0].slice(0, m.index))) continue;
        if (ex.accept.some((a) => new RegExp(String.raw`\b(the|a|an)\s+${noun}\b`, "i").test(a))) continue;
        problems.push({ rule: POSSESSIVE_ACCEPT_RULE, file, id: ex.id, severity: "warning", message: `the model answer "${ex.accept[0]}" says "${m[1]} ${noun}" but the Thai "${ex.th}" has no ของ…: "the ${noun}" is just as right. Add an accepted answer with "the ${noun}".` });
      }
    }
  }
  return problems;
}

export const ELLIPTICAL_ACCEPT_RULE = "elliptical-accept";
export const SYNONYM_COMPARATIVE_ACCEPT_RULE = "synonym-comparative-accept";

/** "faster than Ray's bike": the elliptical "than Ray's" is as natural, so it must be accepted too. */
export function checkEllipticalAccept(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en") continue;
        const m = /\bthan\s+([A-Za-z]+)['’]s\s+[a-z]+/.exec(ex.accept[0]);
        if (!m) continue;
        const elliptical = new RegExp(String.raw`\bthan\s+${m[1]}['’]s\s*$`, "i");
        if (ex.accept.some((a) => elliptical.test(a.trim().replace(/[.!?]+$/, "")))) continue;
        problems.push({ rule: ELLIPTICAL_ACCEPT_RULE, file, id: ex.id, severity: "warning", message: `the model answer "${ex.accept[0]}" repeats the noun after "than ${m[1]}'s": "...than ${m[1]}'s" (without the noun) is just as natural. Add it to accept.` });
      }
    }
  }
  return problems;
}

/** Thai เย็นกว่า / หนาวกว่า is both cooler and colder (both taught): the other one must be accepted. */
const SYNONYMS: readonly { th: RegExp; a: string; b: string }[] = [{ th: /เย็นกว่า|หนาวกว่า/, a: "cooler", b: "colder" }];
export function checkSynonymComparativeAccept(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en") continue;
        for (const { th, a, b } of SYNONYMS) {
          if (!th.test(ex.th)) continue;
          const first = ex.accept[0].toLowerCase();
          const have = first.includes(a) ? a : first.includes(b) ? b : undefined;
          if (!have) continue;
          const other = have === a ? b : a;
          if (ex.accept.some((x) => x.toLowerCase().includes(other))) continue;
          problems.push({ rule: SYNONYM_COMPARATIVE_ACCEPT_RULE, file, id: ex.id, severity: "warning", message: `the Thai "${ex.th}" is both "${a}" and "${b}" (both taught), but accept has only "${have}". Add the "${other}" version.` });
        }
      }
    }
  }
  return problems;
}

// Review PR 125 (weeks 49-50):
//  - "look-forward-accept" (ERROR): an accept list with "look forward to" also accepts "I'm / I am looking forward to" and the other way round (both are
//    natural for ตั้งตารอ; future-forms-accept does not ask going to for them).
//  - "still-order-accept" (WARNING): "still isn't / aren't / don't / is not ..." also needs the "is still not" order (contraction folding makes
//    "still isn't" = "still is not", which is a different string from "is still not").
//  - "tag-item-instruction" (WARNING): Thai ending in ใช่ไหม whose accepted answers are question tags must say "question tag" in the instruction
//    (the plain question "Is it ...?" is not accepted, so the learner must know a tag is asked for).
export const LOOK_FORWARD_ACCEPT_RULE = "look-forward-accept";
export const STILL_ORDER_ACCEPT_RULE = "still-order-accept";
export const TAG_ITEM_INSTRUCTION_RULE = "tag-item-instruction";
const low = (s: string) => norm(s).toLowerCase();

export function checkLookForwardAccept(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en") continue;
        const all = ex.accept.map(low);
        const simple = all.some((a) => /\blook\s+forward\s+to\b/.test(a));
        const continuous = all.some((a) => /\b(?:i'm|i\s+am|we're|we\s+are)\s+looking\s+forward\s+to\b/.test(a));
        if (simple === continuous) continue;
        problems.push({ rule: LOOK_FORWARD_ACCEPT_RULE, file, id: ex.id, message: `accept has ${simple ? '"look forward to" but not "I\'m looking forward to"' : '"I\'m looking forward to" but not "I look forward to"'}: both are natural for ตั้งตารอ (the -ing form is a little less formal). Add the other form.` });
      }
    }
  }
  return problems;
}

export function checkStillOrderAccept(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en") continue;
        const all = ex.accept.map(low);
        const still = all.find((a) => /\bstill\s+(?:isn't|aren't|don't|doesn't|is\s+not|are\s+not|do\s+not|does\s+not)\b/.test(a));
        if (!still || all.some((a) => /\b(?:is|are|'s|'re|do|does)\s+still\s+not\b/.test(a))) continue;
        problems.push({ rule: STILL_ORDER_ACCEPT_RULE, file, id: ex.id, severity: "warning", message: `accept has "${still}" but not the order "is still not" (She is still not used to it, She's still not ...): add it; the grader folds isn't = is not but does not move still.` });
      }
    }
  }
  return problems;
}

const TAG_END = /,\s*(?:(?:is|are|am|was|were|do|does|did|have|has|had|can|could|will|would|shall|should)(?:n't)?|won't|can't)\s+(?:it|he|she|you|we|they|i|there)\s*\?\s*$/;
export function checkTagItemInstruction(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en" || !/ใช่ไหม\s*$/.test(ex.th.trim())) continue;
        if (!TAG_END.test(low(ex.accept[0])) || /question tag/i.test(`${ex.instruction.th} ${ex.instruction.en ?? ""}`)) continue;
        problems.push({ rule: TAG_ITEM_INSTRUCTION_RULE, file, id: ex.id, severity: "warning", message: `th "${ex.th}" ends in ใช่ไหม and the answers are question tags, but the instruction does not ask for one: write "แปลเป็นภาษาอังกฤษ ลงท้ายด้วย question tag" (the plain question is not accepted).` });
      }
    }
  }
  return problems;
}
