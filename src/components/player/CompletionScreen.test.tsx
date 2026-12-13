import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { smallTargets } from "@/components/exercises/touch-target-check";
import type { CompleteLessonResponse } from "@/lib/attempts/contract";
import { CompletionScreen, type Completion } from "./CompletionScreen";

const WORDS = [{ id: "v-hello", word: "hello", th: "สวัสดี" }, { id: "v-name", word: "name", th: "ชื่อ" }];
const response: CompleteLessonResponse = {
  progress: { day: 1, status: "done", score: 0.8, completedAt: "2026-11-25T10:00:00.000Z" }, streak: { current: 3, longest: 5 }, currentDay: 2, pendingCheckpoint: null,
  summary: { wordsLearned: 5, plan: { status: "on_track", daysBehind: -1, projectedFinish: "2027-11-24" } },
};
const show = (result: Completion | null, words = WORDS) => render(<CompletionScreen day={1} result={result} localScore={0.5} onRetry={() => {}} newWords={words} />);
/** DOM order: is `a` before `b`? */
const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
/** The score inside the ring: label and number are one line of text ("คะแนนบทเรียน 80%"), styled in two pieces. */
const score = () => screen.getByTestId("score");

describe("CompletionScreen: the lesson summary", () => {
  it("the score is rounded down like every other score in the app: 69.9% shows as 69%", () => {
    show({ status: "done", response: { ...response, progress: { ...response.progress, score: 0.699 } } });
    expect(score()).toHaveTextContent(/^คะแนนบทเรียน 69%$/);
  });

  it("done: score and streak as before, then the summary (words learned, plan, new words), then the same buttons", () => {
    show({ status: "done", response });
    expect(score()).toHaveTextContent(/^คะแนนบทเรียน 80%$/);
    const heading = screen.getByRole("heading", { level: 2, name: "สรุปวันนี้" });
    const nextLesson = screen.getByRole("link", { name: "ไปบทถัดไป" });
    expect(screen.getByText("สตรีค 3 วัน")).toBeInTheDocument();
    expect(screen.getByText("นานที่สุด 5 วัน")).toBeInTheDocument();
    expect(screen.getByText("5 คำ")).toBeInTheDocument();
    expect(screen.getByText("ทันแผน")).toBeInTheDocument();
    expect(screen.getByText("คำใหม่วันนี้ (2)")).toBeInTheDocument();
    expect(before(score(), heading)).toBe(true);
    expect(before(heading, nextLesson)).toBe(true);
    expect(nextLesson).toHaveAttribute("href", "/day/2");
    expect(screen.getByRole("link", { name: "กลับหน้าแรก" })).toHaveAttribute("href", "/");
  });

  it("done with no summary = not the first completion of this day (the server sends the summary only then): no summary block, everything else as before", () => {
    const { summary: _, ...again } = response;
    void _;
    show({ status: "done", response: again });
    expect(screen.queryByRole("heading", { level: 2, name: "สรุปวันนี้" })).toBeNull();
    expect(screen.queryByText(/คำใหม่วันนี้/)).toBeNull();
    expect(screen.queryByText("คำที่เรียนแล้ว")).toBeNull();
    expect(score()).toHaveTextContent(/^คะแนนบทเรียน 80%$/);
    expect(screen.getByRole("link", { name: "ไปบทถัดไป" })).toBeInTheDocument();
  });

  it("queued offline: 'จะบันทึกเมื่อออนไลน์' and the list of new words, no number and no plan", () => {
    show({ status: "queued" });
    expect(screen.getByText("จะบันทึกเมื่อออนไลน์")).toBeInTheDocument();
    expect(screen.getByText("คำใหม่วันนี้ (2)")).toBeInTheDocument();
    expect(screen.queryByText("คำที่เรียนแล้ว")).toBeNull();
    expect(screen.queryByText("แผน 365 วัน")).toBeNull();
  });

  it("still saving (no answer yet): the list is already there", () => {
    show(null);
    expect(screen.getByText("กำลังบันทึก…")).toBeInTheDocument();
    expect(screen.getByText("คำใหม่วันนี้ (2)")).toBeInTheDocument();
  });

  it("saving failed, retry offered: the list stays", () => {
    show({ status: "error" });
    expect(screen.getByRole("button", { name: "ลองอีกครั้ง" })).toBeInTheDocument();
    expect(screen.getByText("คำใหม่วันนี้ (2)")).toBeInTheDocument();
  });

  it("the server refused the completion (locked day): no summary of a lesson that was not saved", () => {
    show({ status: "rejected", code: 409 });
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: "สรุปวันนี้" })).toBeNull();
    expect(screen.queryByText(/คำใหม่วันนี้/)).toBeNull();
  });

  it("a review day (no new words), done: the numbers only", () => {
    show({ status: "done", response }, []);
    expect(screen.getByText("5 คำ")).toBeInTheDocument();
    expect(screen.queryByText(/คำใหม่วันนี้/)).toBeNull();
  });

  it("a review day queued offline: no summary block at all", () => {
    show({ status: "queued" }, []);
    expect(screen.queryByRole("heading", { level: 2, name: "สรุปวันนี้" })).toBeNull();
  });

  it("day 30 done with a checkpoint pending: the checkpoint button is still the primary action after the summary", () => {
    show({ status: "done", response: { ...response, pendingCheckpoint: 30 } });
    expect(screen.getByRole("link", { name: "ไปทำแบบทดสอบ" })).toHaveAttribute("href", "/checkpoint/30");
    expect(before(screen.getByRole("heading", { level: 2, name: "สรุปวันนี้" }), screen.getByRole("link", { name: "ไปทำแบบทดสอบ" }))).toBe(true);
  });
});

// docs/PROGRESS.md section 8: 5 points for a finished lesson, counted from the `progress` row that the FIRST completion of the
// day writes. The server says it was the first completion by sending `summary`; only then is the line shown.
describe("CompletionScreen: +5 แต้ม", () => {
  it("the first completion of the day (the answer carries a summary): one line +5 แต้ม", () => {
    show({ status: "done", response });
    expect(screen.getByText("+5 แต้ม")).toBeInTheDocument();
  });

  it("not shown for a day finished before, while saving, queued offline, refused or failed", () => {
    const { summary: _, ...again } = response;
    void _;
    for (const r of [{ status: "done", response: again }, null, { status: "queued" }, { status: "rejected", code: 409 }, { status: "error" }] as (Completion | null)[]) {
      const { unmount } = show(r);
      expect(screen.queryByText(/แต้ม/)).toBeNull();
      unmount();
    }
  });

  it("in the ui-v3 head: right under the streak, before the summary, kept on one line", () => {
    show({ status: "done", response });
    const line = screen.getByText("+5 แต้ม");
    expect(before(screen.getByText("นานที่สุด 5 วัน"), line)).toBe(true);
    expect(before(line, screen.getByRole("heading", { level: 2, name: "สรุปวันนี้" }))).toBe(true);
    expect(line.className).toMatch(/\bwhitespace-nowrap\b/);
  });
});

describe("CompletionScreen: ui-v3 variant B (score ring, design/ui-v3/mockups/complete-b.html)", () => {
  const classesOf = (root: Element) => [root, ...root.querySelectorAll("*")].map((e) => e.getAttribute("class") ?? "").join(" ");
  const STATES: [string, Completion | null, number | null][] = [
    ["done", { status: "done", response }, 0.5],
    ["saving", null, 0.5],
    ["saving, nothing scored", null, null],
    ["queued", { status: "queued" }, 0.5],
    ["rejected 409", { status: "rejected", code: 409 }, 0.5],
    ["rejected 400", { status: "rejected", code: 400 }, null],
    ["error", { status: "error" }, 0.5],
    ["checkpoint pending", { status: "done", response: { ...response, pendingCheckpoint: 30 } }, 0.5],
  ];
  const showWith = (result: Completion | null, localScore: number | null) =>
    render(<CompletionScreen day={1} result={result} localScore={localScore} onRetry={() => {}} newWords={WORDS} />);

  it.each([
    [0, "0%"],
    [1, "100%"],
    [0.579, "57%"],
  ])("score %f: the ring shows it as text inside, and the drawing is hidden from screen readers", (value, shown) => {
    const { container } = show({ status: "done", response: { ...response, progress: { ...response.progress, score: value } } });
    expect(score()).toHaveTextContent(new RegExp(`^คะแนนบทเรียน ${shown}$`));
    const svg = container.querySelector("main svg")!;
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg.contains(score())).toBe(false);
  });

  it("the ring comes first, then the one h1, then the streak (heading order kept: h1 then the summary's h2)", () => {
    show({ status: "done", response });
    const h1 = screen.getByRole("heading", { level: 1, name: "จบบทเรียนแล้ว" });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(before(score(), h1)).toBe(true);
    expect(before(h1, screen.getByText("สตรีค 3 วัน"))).toBe(true);
    expect(before(screen.getByText("นานที่สุด 5 วัน"), screen.getByRole("heading", { level: 2, name: "สรุปวันนี้" }))).toBe(true);
  });

  it("nothing scored and no answer yet: no ring and no score, the quiet ✓ instead (as before)", () => {
    const { container } = showWith(null, null);
    expect(screen.queryByTestId("score")).toBeNull();
    expect(container.querySelector("circle")).toBeNull();
    expect(screen.getByText("✓").closest("[aria-hidden=true]")).not.toBeNull();
  });

  it("the arc is the only thing that moves, through the class that only animates without reduced motion", () => {
    const { container } = show({ status: "done", response });
    const moving = [...container.querySelectorAll("[class]")].filter((e) => /score-ring-draw|feedback-|animate-|\btransition(-|\b)/.test(e.getAttribute("class")!));
    expect(moving).toHaveLength(1);
    expect(moving[0].tagName.toLowerCase()).toBe("circle");
  });

  it("every fact the old screen showed is still there (score, streak and longest, saving / queued / refused / retry, summary, buttons)", () => {
    const { unmount } = show({ status: "done", response: { ...response, pendingCheckpoint: 30 } });
    expect(score()).toHaveTextContent("80%");
    expect(screen.getByText("สตรีค 3 วัน")).toBeInTheDocument();
    expect(screen.getByText("นานที่สุด 5 วัน")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ไปทำแบบทดสอบ" })).toHaveAttribute("href", "/checkpoint/30");
    expect(screen.getByRole("link", { name: "กลับหน้าแรก" })).toHaveAttribute("href", "/");
    unmount();
    const r = showWith(null, 0.5);
    expect(screen.getByText("กำลังบันทึก…")).toBeInTheDocument();
    expect(score()).toHaveTextContent("50%");
    r.unmount();
    const q = showWith({ status: "queued" }, 0.5);
    expect(screen.getByText("จะบันทึกเมื่อออนไลน์")).toBeInTheDocument();
    q.unmount();
    const l = showWith({ status: "rejected", code: 409 }, 0.5);
    expect(screen.getByRole("alert")).toHaveTextContent("บทเรียนนี้ยังถูกล็อกอยู่ จึงบันทึกผลไม่ได้ ให้เรียนบทก่อนหน้าให้จบก่อน");
    l.unmount();
    const f = showWith({ status: "rejected", code: 400 }, 0.5);
    expect(screen.getByRole("alert")).toHaveTextContent("บันทึกไม่สำเร็จ กรุณาลองเรียนบทนี้ใหม่อีกครั้งภายหลัง");
    f.unmount();
    showWith({ status: "error" }, 0.5);
    expect(screen.getByRole("alert")).toHaveTextContent("บันทึกไม่สำเร็จ ลองอีกครั้งได้");
    expect(screen.getByRole("button", { name: "ลองอีกครั้ง" })).toBeInTheDocument();
  });

  it.each(STATES)("ui-v3 system (%s): Thai never under 14px, no line height under 1.4, two radii, borders only on tappables and row lines, 44px targets", (_n, result, local) => {
    const { container } = showWith(result, local);
    const classes = classesOf(container);
    expect(classes).not.toMatch(/\btext-(xs|\[1[0-3]px\])/);
    expect(classes).not.toMatch(/\brounded-(sm|md|lg|2xl|3xl|\[14px\])\b|\brounded(?=\s|$)/);
    expect(classes).not.toMatch(/\bleading-(none|tight|snug)\b/);
    const bordered = [...container.querySelectorAll("[class]")].filter((e) => /(^|\s)border(-[trbl2])?(\s|$)/.test(e.getAttribute("class")!));
    // allowed: tappables without a fill, and a result (the ✓ ring in the good colour, README place 2)
    const allowed = (e: Element) => ["a", "button"].includes(e.tagName.toLowerCase()) || (e.tagName.toLowerCase() === "span" && /(^|\s)border-good(\s|$)/.test(e.getAttribute("class")!) && /(^|\s)rounded-full(\s|$)/.test(e.getAttribute("class")!));
    expect(bordered.filter((e) => !allowed(e)).map((e) => e.outerHTML.slice(0, 80))).toEqual([]);
    expect(smallTargets(container)).toEqual([]);
  });

  it("long Thai messages wrap (no nowrap or truncation on them); a number stays with its unit", () => {
    const { unmount } = showWith({ status: "rejected", code: 409 }, 0.5);
    const msg = screen.getByRole("alert");
    expect(classesOf(msg)).not.toMatch(/\bwhitespace-nowrap\b|\btruncate\b/);
    unmount();
    show({ status: "done", response: { ...response, streak: { current: 365, longest: 365 } } });
    expect(screen.getByText("สตรีค 365 วัน").className).toMatch(/\bwhitespace-nowrap\b/);
    expect(screen.getByText("นานที่สุด 365 วัน").className).toMatch(/\bwhitespace-nowrap\b/);
  });
});
