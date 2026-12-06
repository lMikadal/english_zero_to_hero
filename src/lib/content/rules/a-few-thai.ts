// Rule "a-few-thai" (WARNING): Thai ไม่กี่ ("ไม่กี่คน") reads as the negative "few / not many", while the course teaches
// "a few" = มีอยู่บ้าง (some). A Thai string with ไม่กี่ whose English says "a few" teaches the wrong meaning; write สองสาม
// ("ฉันมีเพื่อนอยู่สองสามคน"). Incident (PR #91): the a few / a little card and its translate prompts.
// Read: every { en, th } pair of a lesson or checkpoint (title, objectives, questions, card examples), a translate_th_en prompt
// with any accepted answer that has "a few", and the examples of the vocab bank. NOT read: the gloss of a bank word (the entry
// "few" explains both meanings there) and ไม่กี่ with any other English ("a handful of people", "not many", a bare "few").
// A warning: a translator may have a reason; the reviewer decides.
import type { Problem } from "../loader";
import type { RuleContext } from "./context";

export const A_FEW_THAI_RULE = "a-few-thai";

const clash = (en: string, th: string) => th.includes("ไม่กี่") && /\ba few\b/i.test(en);
const MESSAGE = `ไม่กี่ reads as "few / not many" (negative), but the English is "a few" (some). Write สองสาม ("ฉันมีเพื่อนอยู่สองสามคน"), or change the English.`;

/** Every { en, th } pair inside `node`, depth first. */
function* pairs(node: unknown): Generator<{ en: string; th: string }> {
  if (Array.isArray(node)) for (const x of node) yield* pairs(x);
  else if (node && typeof node === "object") {
    const o = node as Record<string, unknown>;
    if (typeof o.en === "string" && typeof o.th === "string") yield { en: o.en, th: o.th };
    for (const v of Object.values(o)) yield* pairs(v);
  }
}

export function checkAFewThai(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const add = (file: string, id: string | undefined, en: string, th: string) => problems.push({ rule: A_FEW_THAI_RULE, file, ...(id ? { id } : {}), severity: "warning", message: `th "${th}" / "${en}": ${MESSAGE}` });
  for (const { file, sections, doc } of ctx.units) {
    // everything of the file but its sections (those are read one by one below)
    const head = Object.fromEntries(Object.entries(doc as unknown as Record<string, unknown>).filter(([key]) => key !== "sections"));
    for (const p of pairs(head)) if (clash(p.en, p.th)) add(file, undefined, p.en, p.th);
    for (const section of sections) {
      if (clash(section.title.en, section.title.th)) add(file, undefined, section.title.en, section.title.th);
      for (const ex of section.exercises) {
        for (const p of pairs(ex)) if (clash(p.en, p.th)) add(file, ex.id, p.en, p.th);
        if (ex.type === "translate_th_en") {
          const en = ex.accept.find((a) => clash(a, ex.th));
          if (en) add(file, ex.id, en, ex.th);
        }
      }
    }
  }
  for (const { item, file } of ctx.bank.values()) for (const e of item.examples) if (clash(e.en, e.th)) add(file, item.id, e.en, e.th);
  return problems;
}
