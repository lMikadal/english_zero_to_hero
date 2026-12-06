// Rules from the review of PR 126 (days 351-365).
//  "model-meets-checklist" (ERROR)   in a challenge lesson, the self-check list of a free_write / speak_answer (its instruction or its `checklist` items) quotes English the learner must
//                                    use: a group "(although, therefore, despite หรือ so that)" or an opener "ขึ้นต้นด้วย Also, หรือ In addition,". One
//                                    form of every group must be in the model (a read_passage text or a listening audioText of the lesson): the d364
//                                    draft asked for although / therefore / despite / so that and its model used none.
//  "opener-not-last"       (ERROR)   an accepted answer (translate_th_en accept, arrange_words answer / accept) ending with a sentence-opening phrase:
//                                    in conclusion, however, for example, in addition, therefore ("Technology is a useful tool in conclusion", d356).
//                                    "in my opinion" at the end is English and is not read; "first" is left out ("Who goes first?", "I came first").
//  "student-accept"        (WARNING) Thai นักเรียน in a translate_th_en prompt with "pupil" accepted but no "student" form: "students" is what a Thai
//                                    learner writes first (d363-write-04).
// Not made a rule: a learner's Thai sample in ค่ะ / ดิฉัน vs ผม / ครับ. The course mixes both (roleplays d257-d318 use ค่ะ, d339-d354 ครับ), so
// there is no single convention to check (docs/FINDINGS.md, review PR 126).
import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const MODEL_MEETS_CHECKLIST_RULE = "model-meets-checklist";
export const OPENER_NOT_LAST_RULE = "opener-not-last";
export const STUDENT_ACCEPT_RULE = "student-accept";

const ENGLISH = /^[A-Za-z][A-Za-z' ]*$/;
const alternatives = (s: string): string[] => s.split(/,|หรือ/).map((x) => x.trim()).filter((x) => ENGLISH.test(x));

/** The groups of English forms a checklist asks for: each group is satisfied by any one of its forms. */
export function checklistGroups(th: string): string[][] {
  const groups: string[][] = [];
  for (const m of th.matchAll(/\(([^()]*)\)/g)) {
    if (!m[1].includes("หรือ")) continue;
    const alts = alternatives(m[1]);
    if (alts.length >= 2) groups.push(alts);
  }
  for (const m of th.matchAll(/ขึ้นต้นด้วย\s+([A-Za-z][A-Za-z' ]*,(?:\s*หรือ\s*[A-Za-z][A-Za-z' ]*,)*)/g)) {
    const alts = alternatives(m[1]);
    if (alts.length > 0) groups.push(alts);
  }
  return groups;
}

const has = (text: string, form: string) => new RegExp(`\\b${form.replace(/\s+/g, "\\s+")}\\b`, "i").test(text);

export function checkModelMeetsChecklist(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections, doc, kind } of ctx.units) {
    if (kind !== "lesson" || !("type" in doc) || doc.type !== "challenge") continue;
    const exs = sections.flatMap((s) => s.exercises);
    const models = exs.flatMap((e) => (e.type === "read_passage" ? [e.text] : e.type === "listen_choose" ? [e.audioText] : []));
    if (models.length === 0) continue;
    for (const ex of exs) {
      if (ex.type !== "free_write" && ex.type !== "speak_answer") continue;
      const listed = [ex.instruction.th, ...(ex.checklist ?? []).map((c) => c.th)].join("\n");
      for (const group of checklistGroups(listed)) {
        if (models.some((m) => group.some((g) => has(m, g)))) continue;
        problems.push({ rule: MODEL_MEETS_CHECKLIST_RULE, file, id: ex.id, message: `the checklist asks for ${group.map((g) => `"${g}"`).join(" or ")}, but no model text of this challenge (read_passage / listening) uses any of them. The model must pass its own checklist: add one to the model, or change the list.` });
      }
    }
  }
  return problems;
}

const OPENER_LAST = /(?:^|[\s,])(in conclusion|however|for example|in addition|therefore)$/;

export function checkOpenerNotLast(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const ex of sections.flatMap((s) => s.exercises)) {
      const answers = ex.type === "translate_th_en" ? ex.accept : ex.type === "arrange_words" ? [ex.answer, ...(ex.accept ?? [])] : [];
      for (const a of answers) {
        const m = OPENER_LAST.exec(a.toLowerCase().replace(/[.!?\s]+$/, ""));
        if (m) problems.push({ rule: OPENER_NOT_LAST_RULE, file, id: ex.id, message: `"${a}" ends with "${m[1]}", which opens a sentence (or sits between commas), never ends one. Remove this answer or move the phrase to the front ("${m[1][0].toUpperCase()}${m[1].slice(1)}, ...").` });
      }
    }
  }
  return problems;
}

export function checkStudentAccept(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const ex of sections.flatMap((s) => s.exercises)) {
      if (ex.type !== "translate_th_en" || !ex.th.includes("นักเรียน")) continue;
      if (ex.accept.some((a) => /\bpupils?\b/i.test(a)) && !ex.accept.some((a) => /\bstudents?\b/i.test(a)))
        problems.push({ rule: STUDENT_ACCEPT_RULE, file, id: ex.id, severity: "warning", message: `the Thai has นักเรียน and "pupil" is accepted, but no answer has "student", the word a Thai learner writes first. Add the student forms.` });
    }
  }
  return problems;
}
