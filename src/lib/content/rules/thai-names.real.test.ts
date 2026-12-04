// @vitest-environment node
// Mutation check on the real lessons: spoil each exact Thai name spelling and the rule must notice (recall), and the unspoiled
// lessons must be clean (precision; also enforced by content:validate).
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readContent } from "../loader";
import { THAI_NAMES, THAI_NAME_IS_A_WORD } from "./allowlists";
import { buildContext } from "./context";
import { isKnownThaiWord, thaiNameMismatches } from "./thai-names";

const content = readContent(path.resolve(import.meta.dirname, "../../../../content"));
const { lessons } = content;
const isWord = isKnownThaiWord(buildContext(content));
const THAI = /[฀-๿]/;
function* thaiStrings(o: unknown, key = ""): Generator<string> {
  if (typeof o === "string") { if (THAI.test(o) && key !== "tipTh") yield o; }
  else if (Array.isArray(o)) for (const v of o) yield* thaiStrings(v, key);
  else if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) yield* thaiStrings(v, k);
}
const checked = Object.fromEntries(Object.entries(THAI_NAMES).filter(([n]) => !THAI_NAME_IS_A_WORD.includes(n)));

/** Spoil every name occurrence of `texts` three ways; count the spoiled spellings the rule finds, and remember the Thai words next to the misses. */
function measureTexts(texts: Iterable<string>) {
  let total = 0, found = 0;
  const missed = new Map<string, number>();
  {
    for (const text of texts) {
      for (const [name, form] of Object.entries(checked)) {
        if (!text.includes(form) || thaiNameMismatches(text, { [name]: form }, THAI_NAMES, isWord).length > 0) continue;
        for (const spoiled of [text.replace(form, `${form}ว`), text.replace(form, `${form}${[...form].at(-1)}`), text.replace(form, `${form}ค`)]) {
          total++;
          if (thaiNameMismatches(spoiled, { [name]: form }, THAI_NAMES, isWord).length > 0) { found++; continue; }
          const at = text.indexOf(form);
          const before = [...text.slice(0, at)].slice(-4).join(""), after = [...text.slice(at + form.length)].slice(0, 4).join("");
          for (const n of [`<- ${before}`, `-> ${after}`]) missed.set(n, (missed.get(n) ?? 0) + 1);
        }
      }
    }
  }
  const top = [...missed.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([n, c]) => `${n} (${c})`).join("; ");
  return { total, found, top };
}

/** The same measurement on every Thai string of the lessons accepted by `keep`. */
const measure = (keep: (day: number) => boolean) => measureTexts(lessons.filter((l) => keep(l.lesson.day)).flatMap((l) => [...thaiStrings(l.lesson)]));

describe("the recall measurement counts names, not Thai words that contain a name's spelling", () => {
  it("พิม (Pim) inside พิมพ์ 'to type' of the dictation instruction is not an occurrence of the name", () => {
    expect(measureTexts(["ฟังแล้วพิมพ์ตาม"]).total).toBe(0);
    expect(measureTexts(["ฟังแล้วพิมพ์ตาม แล้วตอบว่าพิมอายุเท่าไร"])).toMatchObject({ total: 3, found: 3 });
  });
  it("nor เจน (Jen) inside ชัดเจน 'clear', nor แอน / แนน inside the Thai respelling of 'animal'", () => {
    expect(measureTexts(["พูดให้ชัดเจน", "animal เป็น 'แอนิเมิน'", "อ่านว่า 'อะแนนิเมิล'"]).total).toBe(0);
  });
});

describe("thai-names on the real lessons", () => {
  it("finds a spoiled spelling on the frozen corpus of days 1-150 (calibration of the BEFORE / AFTER lists: 0.614 when frozen)", () => {
    const { total, found } = measure((d) => d <= 150);
    console.info(`thai-names recall, days 1-150: ${found}/${total} = ${(found / total).toFixed(3)}`);
    expect(total).toBeGreaterThan(1400); // every real name occurrence, spoiled three ways: it must not shrink silently
    expect(found / total).toBeGreaterThanOrEqual(0.6);
  });
  it("finds a spoiled spelling in the NEW lessons (days > 150) too: a decline there is measured, with the neighbouring particles that are missing", () => {
    const { total, found, top } = measure((d) => d > 150);
    console.info(`thai-names recall, days > 150: ${found}/${total} = ${(found / total).toFixed(3)}; most-missed neighbours: ${top}`);
    expect(total, "the new lessons must contain Thai names").toBeGreaterThan(50);
    expect(found / total, `add these neighbouring words to BEFORE / AFTER in thai-names.ts: ${top}`).toBeGreaterThanOrEqual(0.6);
  });
});
