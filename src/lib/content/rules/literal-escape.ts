// Rule "literal-escape" (ERROR): the two characters backslash + n (or t) in a text field show on the learner's screen as "\n".
// A real line break is the JSON escape \n (one character); a double-escaped \\n in the file is the bug (it happened in weeks 11 and 12 when
// a builder script wrote "\\n"). Read: every string of every lesson, checkpoint and vocab entry, with its path in the message.
import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const LITERAL_ESCAPE_RULE = "literal-escape";
const BAD = /\\[nt]/;

function walk(value: unknown, path: string, hit: (path: string, text: string) => void): void {
  if (typeof value === "string") { if (BAD.test(value)) hit(path, value); return; }
  if (Array.isArray(value)) { value.forEach((v, i) => walk(v, `${path}[${i}]`, hit)); return; }
  if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) walk(v, path ? `${path}.${k}` : k, hit);
}

export function checkLiteralEscape(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const message = (path: string, text: string) => `${path} contains a literal backslash-n or backslash-t ("${text.slice(0, 40).replace(/\\/g, "\\\\")}..."): it would show on screen. Use a real line break (\\n in JSON, one character), not a double-escaped one.`;
  for (const { file, lesson } of ctx.lessons) {
    for (const section of lesson.sections) {
      for (const ex of section.exercises) walk(ex, "", (path, text) => problems.push({ rule: LITERAL_ESCAPE_RULE, file, id: ex.id, message: message(path, text) }));
    }
    walk({ title: lesson.title, objectives: lesson.objectives }, "", (path, text) => problems.push({ rule: LITERAL_ESCAPE_RULE, file, id: `d${String(lesson.day).padStart(3, "0")}`, message: message(path, text) }));
  }
  for (const { file, checkpoint } of ctx.checkpoints) {
    for (const section of checkpoint.sections) for (const ex of section.exercises) walk(ex, "", (path, text) => problems.push({ rule: LITERAL_ESCAPE_RULE, file, id: ex.id, message: message(path, text) }));
  }
  for (const { file, item } of ctx.bank.values()) walk(item, "", (path, text) => problems.push({ rule: LITERAL_ESCAPE_RULE, file, id: item.id, message: message(path, text) }));
  return problems;
}
