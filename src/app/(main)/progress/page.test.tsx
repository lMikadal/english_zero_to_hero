import { missingLangEn, thaiUnderEn } from "@/components/exercises/a11y-check";
import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProgressPageData } from "@/db/queries/progress-page";
import { buildProgressHistory } from "@/lib/progress/history";
import { levelProgress } from "@/lib/rewards/level";
import Page, { dynamic } from "./page";

const query = vi.hoisted(() => ({ result: null as unknown as ProgressPageData | Error }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/server/current-user", () => ({ getCurrentUserId: async () => "local" }));
vi.mock("@/db/queries/progress-page", () => ({
  getProgressPage: async () => {
    if (query.result instanceof Error) throw query.result;
    return query.result;
  },
}));

const getRewards = vi.hoisted(() => vi.fn());
vi.mock("@/db/queries/rewards", () => ({ getRewards }));
const rewardsOf = (lifetime: number) => ({ lifetime, balance: lifetime, level: levelProgress(lifetime).level, progress: levelProgress(lifetime) });

const fresh: ProgressPageData = {
  cefr: { level: "preA1", next: { level: "A1", checkpointDay: 60, minKnownWords: 310 }, percentToNext: 0 },
  words: { known: 0, learned: 0, byLevel: [] },
  plan: { done: 0, total: 365, status: "on_track", daysBehind: 0, projectedFinish: null, courseComplete: false },
  streak: { current: 0, longest: 0 },
  checkpoints: [],
  weakPoints: [],
  history: buildProgressHistory({ now: new Date("2026-12-09T05:00:00Z"), timeZone: null, activeDates: [], progress: [], attempts: [], cards: [], isWord: () => true }),
};
const show = async () => render(await Page());
const section = (name: string) => screen.getByRole("region", { name });
/** A paragraph by its whole text, when part of it is a lang="en" span. */
const para = (text: string) => (_: string, el: Element | null) => el?.tagName === "P" && el.textContent === text;

describe("progress page", () => {
  beforeEach(() => {
    query.result = fresh;
    getRewards.mockReset();
    getRewards.mockResolvedValue(rewardsOf(40));
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  describe("level card (points, docs/PROGRESS.md section 8; not the CEFR estimate)", () => {
    it("shows the level, the lifetime points and the way to the next level, with a link to the jigsaw", async () => {
      await show();
      const s = section("เลเวล 3");
      expect(s).toHaveTextContent("แต้มสะสมทั้งหมด 40 แต้ม");
      expect(s).toHaveTextContent("อีก 14 แต้มถึงเลเวล 4");
      expect(within(s).getByRole("progressbar", { name: "ไปเลเวล 4" })).toHaveAttribute("aria-valuenow", "12");
      expect(within(s).getByRole("link", { name: "ดูแต้มและจิ๊กซอว์" })).toHaveAttribute("href", "/rewards");
      expect(getRewards).toHaveBeenCalledWith({}, "local", expect.any(Date), []);
    });

    it("is a ui-v3 block: card colour, 20px radius, no border, Thai at 14px or more", async () => {
      await show();
      const s = section("เลเวล 3");
      const classes = [s, ...s.querySelectorAll("*")].map((e) => e.getAttribute("class") ?? "").join(" ");
      expect(s.className).toMatch(/\brounded-\[20px\]/);
      expect(s.className).not.toMatch(/\bborder\b/);
      expect(classes).not.toMatch(/\btext-(xs|\[1[0-3]px\])/);
    });

    it("a failed read leaves the card out; the rest of the page stays", async () => {
      getRewards.mockRejectedValue(new Error("boom"));
      await show();
      expect(screen.queryByText(/แต้ม/)).toBeNull();
      expect(screen.getByRole("heading", { level: 1, name: "พัฒนาการ" })).toBeInTheDocument();
    });
  });

  it("is rendered per request (learner data, never cached)", () => expect(dynamic).toBe("force-dynamic"));

  it.each([
    ["a new learner", fresh],
    ["a learner with data in every card", {
      ...fresh,
      cefr: { level: "A2+", next: { level: "B1", checkpointDay: 360, minKnownWords: 1630 }, percentToNext: 61 },
      words: { known: 3, learned: 5, byLevel: [{ level: "A1", known: 2, learned: 3 }, { level: "outside", known: 1, learned: 2 }] },
      plan: { done: 40, total: 365, status: "behind", daysBehind: 6, projectedFinish: "2027-03-12", courseComplete: false },
      streak: { current: 3, longest: 12 },
      checkpoints: [{ afterDay: 30, best: 0.82, passed: true, sittings: 1 }],
      weakPoints: [
        { angle: "phoneme", key: "phoneme:dh", label: { th: "เสียง /ð/", en: null }, errorRate: 0.42 },
        { angle: "vocab", key: "vocab:v-cat", label: { th: "คำว่า", en: "cat" }, errorRate: 0.335 },
      ],
    } satisfies ProgressPageData],
  ] as const)("keeps Thai out of lang=en and every Latin text under lang=en (%s)", async (_name, data) => {
    query.result = data;
    const { container } = await show();
    expect(missingLangEn(container)).toEqual([]);
    expect(thaiUnderEn(container)).toEqual([]);
  });

  it("has its Thai heading", async () => {
    await show();
    expect(screen.getByRole("heading", { level: 1, name: "พัฒนาการ" })).toBeInTheDocument();
  });

  it("ends with the four history sections; a new learner sees their empty states, not charts of zeros", async () => {
    await show();
    const h2 = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(h2.slice(-4)).toEqual(["วันที่เรียน 8 สัปดาห์ล่าสุด", "คะแนนบทเรียนรายสัปดาห์", "ทักษะ: 14 วันล่าสุดเทียบกับ 14 วันก่อนหน้า", "คำที่เรียนสะสม"]);
    for (const name of h2.slice(-4)) expect(within(section(name ?? "")).getByText(/^ยังไม่มีข้อมูลพอ/)).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("names each region once, by its heading (aria-labelledby, not a second aria-label)", async () => {
    await show();
    const regions = screen.getAllByRole("region");
    expect(regions.length).toBeGreaterThan(3);
    for (const r of regions.filter((r) => r.querySelector("h2"))) {
      expect(r).not.toHaveAttribute("aria-label");
      expect(r).toHaveAttribute("aria-labelledby", r.querySelector("h2")?.id);
    }
  });

  describe("estimated level", () => {
    it("a new learner: Pre-A1, labelled as an estimate, 0% towards A1 and what A1 needs", async () => {
      await show();
      const s = section("ระดับโดยประมาณ");
      expect(within(s).getByText("Pre-A1")).toBeInTheDocument();
      expect(within(s).getByText(/ประมาณจากผลในแอป/)).toBeInTheDocument();
      const bar = within(s).getByRole("progressbar", { name: "ความคืบหน้าไประดับ A1" });
      expect(bar).toHaveAttribute("aria-valuenow", "0");
      expect(within(s).getByText(para("ไป A1 แล้ว 0%"))).toBeInTheDocument();
      expect(within(s).getByText(para("A1 ต้องผ่านแบบทดสอบครั้งที่ 2 (หลังวันที่ 60) ได้ 70% ขึ้นไป และรู้จริง 310 คำ"))).toBeInTheDocument();
    });

    it("draws no fill at exactly 0%, and a visible minimum above 0", async () => {
      const { unmount } = await show();
      const bar = within(section("ระดับโดยประมาณ")).getByRole("progressbar");
      expect(bar.firstElementChild).toBeNull();
      unmount();
      query.result = { ...fresh, cefr: { ...fresh.cefr, percentToNext: 1 } };
      await show();
      const fill = within(section("ระดับโดยประมาณ")).getByRole("progressbar").firstElementChild as HTMLElement;
      expect(fill).toHaveStyle({ width: "1%" });
      expect(fill).toHaveClass("min-w-1.5");
    });

    it("A2+ on the way to B1 shows the B1 requirement", async () => {
      query.result = { ...fresh, cefr: { level: "A2+", next: { level: "B1", checkpointDay: 360, minKnownWords: 1630 }, percentToNext: 61 } };
      await show();
      const s = section("ระดับโดยประมาณ");
      expect(within(s).getByText("A2+")).toBeInTheDocument();
      expect(within(s).getByText(para("ไป B1 แล้ว 61%"))).toBeInTheDocument();
      expect(within(s).getByText(para("B1 ต้องผ่านแบบทดสอบครั้งที่ 12 (หลังวันที่ 360) ได้ 70% ขึ้นไป และรู้จริง 1,630 คำ"))).toBeInTheDocument();
    });

    it("at B1 there is no next level and no bar", async () => {
      query.result = { ...fresh, cefr: { level: "B1", next: null, percentToNext: null } };
      await show();
      const s = section("ระดับโดยประมาณ");
      expect(within(s).getByText("B1")).toBeInTheDocument();
      expect(within(s).queryByRole("progressbar")).not.toBeInTheDocument();
      expect(within(s).getByText("ระดับสูงสุดของหลักสูตรนี้")).toBeInTheDocument();
    });
  });

  describe("words", () => {
    it("a new learner sees 0 known and 0 learned and no level split", async () => {
      await show();
      const s = section("คำศัพท์");
      expect(within(s).getByText("รู้จริง", { selector: "dt" }).nextSibling).toHaveTextContent("0 คำ");
      expect(within(s).getByText("เรียนแล้ว", { selector: "dt" }).nextSibling).toHaveTextContent("0 คำ");
      expect(within(s).queryByRole("table")).not.toBeInTheDocument();
    });

    it("links the word bank (/words) from the words card", async () => {
      await show();
      expect(within(section("คำศัพท์")).getByRole("link", { name: "ดูคำทั้งหมดในคลังคำ" })).toHaveAttribute("href", "/words");
    });

    it("shows the totals with thousands separators and a row per Oxford level", async () => {
      query.result = {
        ...fresh,
        words: { known: 1240, learned: 1553, byLevel: [{ level: "A1", known: 800, learned: 900 }, { level: "A2", known: 440, learned: 653 }] },
      };
      await show();
      const s = section("คำศัพท์");
      expect(within(s).getByText("รู้จริง", { selector: "dt" }).nextSibling).toHaveTextContent("1,240 คำ");
      expect(within(s).getByText("เรียนแล้ว", { selector: "dt" }).nextSibling).toHaveTextContent("1,553 คำ");
      const rows = within(s).getAllByRole("row").map((r) => r.textContent);
      expect(rows).toEqual(["ระดับ Oxfordรู้จริงเรียนแล้ว", "A1800900", "A2440653"]);
    });
  });

  describe("words outside the Oxford list", () => {
    it('labels the "outside" row in Thai after the CEFR rows', async () => {
      query.result = {
        ...fresh,
        words: { known: 3, learned: 5, byLevel: [{ level: "A1", known: 2, learned: 3 }, { level: "outside", known: 1, learned: 2 }] },
      };
      await show();
      const rows = within(section("คำศัพท์")).getAllByRole("row").map((r) => r.textContent);
      expect(rows).toEqual(["ระดับ Oxfordรู้จริงเรียนแล้ว", "A123", "นอก Oxford 300012"]);
    });
  });

  describe("plan", () => {
    it("on track with no finish date yet", async () => {
      await show();
      const s = section("แผน 365 วัน");
      expect(within(s).getByText("เรียนจบแล้ว").nextSibling).toHaveTextContent("0 / 365 บท");
      expect(within(s).getByText("ทันแผน")).toBeInTheDocument();
      expect(within(s).getByText("คาดว่าจบ").nextSibling).toHaveTextContent("ยังคำนวณวันจบไม่ได้");
    });

    it("behind: the days and the projected finish date in Thai", async () => {
      query.result = { ...fresh, plan: { done: 40, total: 365, status: "behind", daysBehind: 6, projectedFinish: "2027-03-12", courseComplete: false } };
      await show();
      const s = section("แผน 365 วัน");
      expect(within(s).getByText("ช้ากว่าแผน 6 วัน")).toBeInTheDocument();
      expect(within(s).getByText("คาดว่าจบ").nextSibling).toHaveTextContent("12 มี.ค. 2570");
    });

    it("slightly behind", async () => {
      query.result = { ...fresh, plan: { done: 40, total: 365, status: "slightly_behind", daysBehind: 2, projectedFinish: "2027-03-12", courseComplete: false } };
      await show();
      expect(within(section("แผน 365 วัน")).getByText("ช้าเล็กน้อย 2 วัน")).toBeInTheDocument();
    });

    it("all 365 done says so instead of a finish date", async () => {
      query.result = { ...fresh, plan: { done: 365, total: 365, status: "on_track", daysBehind: -1, projectedFinish: "2027-03-12", courseComplete: true } };
      await show();
      const s = section("แผน 365 วัน");
      expect(within(s).getByText("เรียนครบ 365 วันแล้ว")).toBeInTheDocument();
      expect(within(s).queryByText("คาดว่าจบ")).not.toBeInTheDocument();
    });

    it("no plan (a start date that is not a date): the section is left out, the rest stays", async () => {
      query.result = { ...fresh, plan: null };
      await show();
      expect(screen.queryByRole("region", { name: "แผน 365 วัน" })).not.toBeInTheDocument();
      expect(section("สตรีค")).toBeInTheDocument();
    });

    it("streak current and longest", async () => {
      query.result = { ...fresh, streak: { current: 3, longest: 12 } };
      await show();
      const s = section("สตรีค");
      expect(within(s).getByText("สตรีคต่อเนื่อง").nextSibling).toHaveTextContent("3 วัน");
      expect(within(s).getByText("สตรีคนานที่สุด").nextSibling).toHaveTextContent("12 วัน");
    });
  });

  describe("monthly tests", () => {
    it("none taken yet: one plain line", async () => {
      await show();
      const s = section("แบบทดสอบประจำเดือน");
      expect(within(s).getByText("ยังไม่ได้ทำแบบทดสอบประจำเดือน ครั้งแรกเปิดหลังเรียนจบวันที่ 30")).toBeInTheDocument();
      expect(within(s).queryByRole("listitem")).not.toBeInTheDocument();
    });

    it("lists each taken test with its best score and pass / not passed", async () => {
      query.result = {
        ...fresh,
        checkpoints: [
          { afterDay: 30, best: 0.82, passed: true, sittings: 1 },
          { afterDay: 60, best: 0.655, passed: false, sittings: 2 },
        ],
      };
      await show();
      const items = within(section("แบบทดสอบประจำเดือน")).getAllByRole("listitem").map((li) => li.textContent);
      expect(items).toEqual(["ครั้งที่ 1 · วันที่ 1–30ดีที่สุด 82%ผ่าน", "ครั้งที่ 2 · วันที่ 1–60ดีที่สุด 65% · 2 รอบยังไม่ผ่าน"]);
    });
  });

  describe("weak points", () => {
    it("none: says so and when one would appear", async () => {
      await show();
      const s = section("จุดอ่อนที่ต้องแก้");
      expect(within(s).getByText(/ยังไม่พบจุดอ่อน/)).toBeInTheDocument();
      expect(within(s).queryByRole("listitem")).not.toBeInTheDocument();
    });

    it("a plain list with the error rate; an English word is marked lang=en; nothing to press", async () => {
      query.result = {
        ...fresh,
        weakPoints: [
          { angle: "phoneme", key: "phoneme:dh", label: { th: "เสียง /ð/", en: null }, errorRate: 0.42 },
          { angle: "vocab", key: "vocab:v-cat", label: { th: "คำว่า", en: "cat" }, errorRate: 0.335 },
        ],
      };
      await show();
      const s = section("จุดอ่อนที่ต้องแก้");
      expect(within(s).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["เสียง /ð/ผิด 42%", "คำว่า catผิด 33%"] /* 33.5% shows as 33, the same number /weak-points shows */);
      expect(within(s).getByText("cat")).toHaveAttribute("lang", "en");
      expect(within(s).getByText("2 จุด")).toBeInTheDocument();
    });
  });

  it("has no buttons or inputs; its links lead to the word bank, from the weak points to their drills, and to the course summary", async () => {
    query.result = { ...fresh, weakPoints: [{ angle: "skill", key: "listening", label: { th: "ทักษะการฟัง", en: null }, errorRate: 0.5 }] };
    await show();
    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(screen.queryAllByRole("textbox")).toEqual([]);
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href")).sort()).toEqual(["/progress/summary", "/rewards", "/weak-points", "/words"]);
    expect(screen.getByRole("link", { name: "สรุปผลการเรียนทั้งหลักสูตร" })).toHaveAttribute("href", "/progress/summary");
    expect(within(section("จุดอ่อนที่ต้องแก้")).getByRole("link", { name: "ดูทั้งหมดและฝึก" })).toHaveAttribute("href", "/weak-points");
  });

  it("links to the drills even when no weak point is shown (fixed ones are listed there)", async () => {
    await show();
    expect(within(section("จุดอ่อนที่ต้องแก้")).getByRole("link", { name: "ดูทั้งหมดและฝึก" })).toHaveAttribute("href", "/weak-points");
  });

  it("a database error shows the retry screen pointing back to /progress", async () => {
    query.result = new Error("connection refused");
    await show();
    expect(screen.getByRole("alert")).toHaveTextContent("เชื่อมต่อฐานข้อมูลไม่ได้");
    expect(screen.getByRole("link", { name: "ลองใหม่" })).toHaveAttribute("href", "/progress");
  });
});
