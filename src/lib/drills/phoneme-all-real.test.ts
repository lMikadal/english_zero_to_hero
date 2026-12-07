// @vitest-environment node
// Every real sound drill file (content/drills/phoneme-*.json) must give a learner a full first round on any date:
// a drill of 8-12 items and a retest of 8 graded items that are not in the drill. A file that passes the content
// validator but cannot fill a round would show "ข้อยังไม่พอ" to a learner with that weak point.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getPhonemeDrill } from "@/lib/content/repo";
import { buildDrillSession, type DrillData } from "./session";
import { soundLesson } from "./test-fixtures";

const codes = readdirSync(join(process.cwd(), "content", "drills"))
  .map((f) => /^phoneme-([a-z]+)\.json$/.exec(f)?.[1])
  .filter((c): c is string => c !== undefined);
const data: DrillData = { userId: "local", timeZone: "Asia/Bangkok", doneDays: [{ day: 15, completedAt: new Date("2026-01-01T00:00:00Z") }], attempts: [], reviews: [] };
const dates = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 5, 1 + i)).toISOString().slice(0, 10));

describe("every real sound drill file fills a first round", () => {
  it("there are drill files", () => {
    expect(codes.length).toBeGreaterThanOrEqual(26);
  });

  it.each(codes)("phoneme-%s.json: drill of 8-12, retest of 8 graded items outside the drill, on 30 dates", (code) => {
    const file = getPhonemeDrill(code);
    expect(file).not.toBeNull();
    const content = { lesson: (d: number) => (d === 15 ? soundLesson(15, code).lesson : null), word: () => null, phonemeDrill: (c: string) => (c === code ? file : null) };
    for (const date of dates) {
      const s = buildDrillSession(data, content, { angle: "phoneme", key: `phoneme:${code}` }, date, 0);
      if (!s.ok) throw new Error(`${code}: no round 0 on ${date} (${s.reason})`);
      expect(s.drill.length).toBeGreaterThanOrEqual(8);
      expect(s.drill.length).toBeLessThanOrEqual(12);
      expect(s.retest).toHaveLength(8);
      expect(s.retest.every((i) => i.graded)).toBe(true);
      const inDrill = new Set(s.drill.map((i) => i.id));
      expect(s.retest.filter((i) => inDrill.has(i.id))).toEqual([]);
    }
  });
});
