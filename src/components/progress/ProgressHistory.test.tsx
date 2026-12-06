import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { activityGrid, cumulativeWords, skillComparison, weeklyLessonScores, type SkillComparison } from "@/lib/progress/history";
import { attempt } from "@/lib/progress/test-utils";
import { ActivityHistory } from "./ActivityHistory";
import { LessonScoreHistory } from "./LessonScoreHistory";
import { ProgressHistory } from "./ProgressHistory";
import { percent } from "./HistoryCard";
import { SkillHistory } from "./SkillHistory";
import { WordsHistory } from "./WordsHistory";

// Wednesday 9 Dec 2026, 12:00 in Bangkok: the current week starts Monday 7 Dec
const NOW = new Date("2026-12-09T05:00:00Z");
const TZ = "Asia/Bangkok";
const DAY = 86_400_000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
const region = (name: string) => screen.getByRole("region", { name });
/** The rows of the visually-hidden data table, cell texts joined by "|". */
const tableRows = (el: HTMLElement) =>
  within(within(el).getByRole("table")).getAllByRole("row").map((r) => [...r.children].map((c) => c.textContent).join("|"));

describe("ActivityHistory (วันที่เรียน 8 สัปดาห์ล่าสุด)", () => {
  const title = "วันที่เรียน 8 สัปดาห์ล่าสุด";

  it("no active day: an honest empty state, no grid and no table", () => {
    render(<ActivityHistory activity={activityGrid([], "2026-12-09")} />);
    const s = region(title);
    expect(within(s).getByText(/^ยังไม่มีข้อมูลพอ/)).toBeInTheDocument();
    expect(within(s).queryByRole("img")).not.toBeInTheDocument();
    expect(within(s).queryByRole("table")).not.toBeInTheDocument();
  });

  it("the count as text, a labelled grid with a filled mark per active day, and the exact days in the table", () => {
    render(<ActivityHistory activity={activityGrid(["2026-10-19", "2026-11-11", "2026-11-12", "2026-12-09"], "2026-12-09")} />);
    const s = region(title);
    expect(within(s).getByText("เรียน 4 วันจาก 52 วัน")).toBeInTheDocument();
    const img = within(s).getByRole("img", { name: "วันที่เรียน 19 ต.ค. 2569 ถึง 9 ธ.ค. 2569: เรียน 4 วันจาก 52 วัน" });
    expect(img.tagName.toLowerCase()).toBe("svg");
    expect(img).toHaveAttribute("width", "100%");
    expect(img).toHaveAttribute("viewBox");
    // active = filled square, not active = hollow outline, days after today = not drawn
    expect(img.querySelectorAll("[data-day='active']")).toHaveLength(4);
    expect(img.querySelectorAll("[data-day='inactive']")).toHaveLength(48);
    expect(img.querySelector("[data-day='active']")).toHaveClass("fill-accent");
    expect(img.querySelector("[data-day='inactive']")).toHaveClass("fill-none");
    const rows = tableRows(s);
    expect(rows[0]).toBe("สัปดาห์ที่เริ่ม|วันที่เรียน|จำนวนวัน");
    expect(rows[1]).toBe("19 ต.ค. 2569|19 ต.ค. 2569|1");
    expect(rows[4]).toBe("9 พ.ย. 2569|11 พ.ย. 2569, 12 พ.ย. 2569|2");
    expect(rows[2]).toBe("26 ต.ค. 2569|ไม่ได้เรียน|0");
    expect(rows[8]).toBe("7 ธ.ค. 2569|9 ธ.ค. 2569|1");
    expect(within(s).getByRole("table")).toHaveClass("sr-only");
  });
});

describe("LessonScoreHistory (คะแนนบทเรียนรายสัปดาห์)", () => {
  const title = "คะแนนบทเรียนรายสัปดาห์";
  const done = (d: Date, score: number | null) => ({ day: 1, status: "done" as const, score, completedAt: d });

  it("no scored lesson in 12 weeks: the empty state, not 12 zero bars", () => {
    render(<LessonScoreHistory weeks={weeklyLessonScores([done(ago(1), null)], NOW, TZ)} />);
    const s = region(title);
    expect(within(s).getByText(/^ยังไม่มีข้อมูลพอ/)).toBeInTheDocument();
    expect(within(s).queryByRole("img")).not.toBeInTheDocument();
  });

  it("the latest week as text, one bar per week with a score (gaps are not bars), and every week in the table", () => {
    const weeks = weeklyLessonScores([done(ago(1), 0.8), done(ago(2), 0.6), done(ago(22), 0.9), done(ago(23), 0)], NOW, TZ);
    render(<LessonScoreHistory weeks={weeks} />);
    const s = region(title);
    expect(within(s).getByText("เฉลี่ย 70% ในสัปดาห์ที่เริ่ม 7 ธ.ค. 2569 (2 บท)")).toBeInTheDocument();
    expect(within(s).getByText("มีบทเรียนที่จบ 2 จาก 12 สัปดาห์")).toBeInTheDocument();
    const img = within(s).getByRole("img", {
      name: "คะแนนบทเรียนเฉลี่ยรายสัปดาห์: สัปดาห์ที่เริ่ม 16 พ.ย. 2569 45% (2 บท); สัปดาห์ที่เริ่ม 7 ธ.ค. 2569 70% (2 บท); สัปดาห์อื่นไม่มีบทเรียนที่จบ",
    });
    expect(img.querySelectorAll("[data-bar]")).toHaveLength(2);
    const rows = tableRows(s);
    expect(rows).toHaveLength(13);
    expect(rows[0]).toBe("สัปดาห์ที่เริ่ม|คะแนนเฉลี่ย|บทเรียนที่จบ");
    expect(rows[1]).toBe("21 ก.ย. 2569|ไม่มีบทเรียนที่จบ|0");
    expect(rows[9]).toBe("16 พ.ย. 2569|45%|2");
    expect(rows[12]).toBe("7 ธ.ค. 2569|70%|2");
  });

  it("a real 0% week is drawn (a thin bar) and stated; it is not a gap", () => {
    render(<LessonScoreHistory weeks={weeklyLessonScores([done(ago(1), 0)], NOW, TZ)} />);
    const s = region(title);
    expect(within(s).getByText("เฉลี่ย 0% ในสัปดาห์ที่เริ่ม 7 ธ.ค. 2569 (1 บท)")).toBeInTheDocument();
    const bar = within(s).getByRole("img").querySelector("[data-bar]");
    expect(Number(bar?.getAttribute("height"))).toBeGreaterThan(0);
  });
});

describe("SkillHistory (ทักษะ: 14 วันล่าสุดเทียบกับ 14 วันก่อนหน้า)", () => {
  const title = "ทักษะ: 14 วันล่าสุดเทียบกับ 14 วันก่อนหน้า";
  const n = (count: number, over: Parameters<typeof attempt>[0]) => Array.from({ length: count }, () => attempt(over));

  it("no skill with 5 graded answers in either window: the empty state", () => {
    render(<SkillHistory skills={skillComparison(n(4, { skill: "reading", createdAt: ago(1) }), NOW)} />);
    const s = region(title);
    expect(within(s).getByText(/^ยังไม่มีข้อมูลพอ/)).toBeInTheDocument();
    expect(within(s).queryByRole("img")).not.toBeInTheDocument();
  });

  it("a real 0% has no fill (the text says 0%); a share just above zero still shows a sliver", () => {
    const row = (share: number): SkillComparison => ({ skill: "listening", current: { share, graded: 6 }, previous: { share: 0.004, graded: 250 } });
    render(<SkillHistory skills={[row(0)]} />);
    const listening = within(region(title)).getAllByRole("listitem")[0];
    expect(listening).toHaveTextContent("14 วันล่าสุด0%");
    expect(listening.querySelectorAll("[data-bar]")).toHaveLength(1); // only the previous window's 0.4%
  });

  it("two labelled bars per skill with the percentages as text; a thin window says ข้อมูลไม่พอ", () => {
    const skills: SkillComparison[] = skillComparison(
      [
        ...n(8, { skill: "listening", score: 1, createdAt: ago(1) }),
        ...n(2, { skill: "listening", score: 0, createdAt: ago(1) }),
        ...n(5, { skill: "listening", score: 0.6, createdAt: ago(20) }),
        ...n(5, { skill: "reading", score: 0.5, createdAt: ago(20) }),
        ...n(3, { skill: "reading", score: 1, createdAt: ago(2) }),
      ],
      NOW,
    );
    render(<SkillHistory skills={skills} />);
    const s = region(title);
    expect(within(s).getByText("ดีขึ้น 1 ทักษะ · ลดลง 0 ทักษะ · เท่าเดิม 0 ทักษะ")).toBeInTheDocument();
    const img = within(s).getByRole("img", {
      name:
        "สัดส่วนที่ตอบถูก 14 วันล่าสุดเทียบกับ 14 วันก่อนหน้า: การออกเสียง ล่าสุด ข้อมูลไม่พอ ก่อนหน้า ข้อมูลไม่พอ; " +
        "การฟัง ล่าสุด 80% ก่อนหน้า 60%; การพูด ล่าสุด ข้อมูลไม่พอ ก่อนหน้า ข้อมูลไม่พอ; " +
        "การอ่าน ล่าสุด ข้อมูลไม่พอ ก่อนหน้า 50%; การเขียน ล่าสุด ข้อมูลไม่พอ ก่อนหน้า ข้อมูลไม่พอ",
    });
    // the visible labels: each bar has its window's name and value next to it
    const listening = within(img).getByText("การฟัง").closest("li") as HTMLElement;
    expect(listening).toHaveTextContent("14 วันล่าสุด80%");
    expect(listening).toHaveTextContent("14 วันก่อนหน้า60%");
    expect(listening.querySelectorAll("[data-bar]")).toHaveLength(2);
    const reading = within(img).getByText("การอ่าน").closest("li") as HTMLElement;
    expect(reading).toHaveTextContent("14 วันล่าสุดข้อมูลไม่พอ");
    expect(reading.querySelectorAll("[data-bar]")).toHaveLength(1); // no bar where there is no share
    expect(tableRows(s)).toEqual([
      "ทักษะ|14 วันล่าสุด|14 วันก่อนหน้า",
      "การออกเสียง|ข้อมูลไม่พอ (0 ข้อ)|ข้อมูลไม่พอ (0 ข้อ)",
      "การฟัง|80% (10 ข้อ)|60% (5 ข้อ)",
      "การพูด|ข้อมูลไม่พอ (0 ข้อ)|ข้อมูลไม่พอ (0 ข้อ)",
      "การอ่าน|ข้อมูลไม่พอ (3 ข้อ)|50% (5 ข้อ)",
      "การเขียน|ข้อมูลไม่พอ (0 ข้อ)|ข้อมูลไม่พอ (0 ข้อ)",
    ]);
  });
});

describe("WordsHistory (คำที่เรียนสะสม)", () => {
  const title = "คำที่เรียนสะสม";

  it("no word with a card: the empty state", () => {
    render(<WordsHistory words={cumulativeWords([], () => true, NOW, TZ)} />);
    const s = region(title);
    expect(within(s).getByText(/^ยังไม่มีข้อมูลพอ/)).toBeInTheDocument();
    expect(within(s).queryByRole("img")).not.toBeInTheDocument();
  });

  it("the total and the growth as text, a point per week, the exact counts in the table", () => {
    const cards = [
      ...Array.from({ length: 1200 }, (_, i) => ({ vocabId: `v-old-${i}`, createdAt: ago(200) })),
      ...Array.from({ length: 5 }, (_, i) => ({ vocabId: `v-new-${i}`, createdAt: ago(1) })),
    ];
    render(<WordsHistory words={cumulativeWords(cards, () => true, NOW, TZ)} />);
    const s = region(title);
    expect(within(s).getByText("ตอนนี้ 1,205 คำ")).toBeInTheDocument();
    expect(within(s).getByText("เพิ่มขึ้น 5 คำใน 12 สัปดาห์")).toBeInTheDocument();
    const img = within(s).getByRole("img");
    expect(img.getAttribute("aria-label")).toMatch(/^คำที่เรียนสะสมเมื่อสิ้นแต่ละสัปดาห์: สัปดาห์ที่เริ่ม 21 ก.ย. 2569 1,200 คำ; /);
    expect(img.getAttribute("aria-label")).toMatch(/; สัปดาห์ที่เริ่ม 7 ธ.ค. 2569 1,205 คำ$/);
    expect(img.querySelectorAll("[data-point]")).toHaveLength(12);
    const rows = tableRows(s);
    expect(rows).toHaveLength(13);
    expect(rows[0]).toBe("สัปดาห์ที่เริ่ม|คำสะสม");
    expect(rows[1]).toBe("21 ก.ย. 2569|1,200");
    expect(rows[12]).toBe("7 ธ.ค. 2569|1,205");
  });
});

describe("ProgressHistory", () => {
  it("renders the four sections in order", () => {
    const today = "2026-12-09";
    render(
      <ProgressHistory
        history={{
          activity: activityGrid([], today),
          lessonScores: weeklyLessonScores([], NOW, TZ),
          skills: skillComparison([], NOW),
          words: cumulativeWords([], () => true, NOW, TZ),
        }}
      />,
    );
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "วันที่เรียน 8 สัปดาห์ล่าสุด",
      "คะแนนบทเรียนรายสัปดาห์",
      "ทักษะ: 14 วันล่าสุดเทียบกับ 14 วันก่อนหน้า",
      "คำที่เรียนสะสม",
    ]);
  });
});

describe("percent: the history charts round down like the rest of the app", () => {
  it("69.9% is 69%, 29% stays 29%, 100% is 100%", () => {
    expect([0.699, 0.29, 1, 0].map(percent)).toEqual(["69%", "29%", "100%", "0%"]);
  });
});
