import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { CompletePracticeResponse, ReplaySkill } from "@/lib/attempts/contract";
import type { CompleteResult } from "@/lib/offline/sink";
import { smallTargets } from "@/components/exercises/touch-target-check";
import { PracticeCompletionScreen, type PracticeCompletion } from "./PracticeCompletionScreen";

/** The score inside the ring: label and number are one line of text ("คะแนนรอบนี้ 70%"), styled in two pieces. */
const score = () => screen.getByTestId("score");
const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const classesOf = (root: Element) => [root, ...root.querySelectorAll("*")].map((e) => e.getAttribute("class") ?? "").join(" ");

const response = (over: Partial<CompletePracticeResponse> = {}): CompleteResult<CompletePracticeResponse> => ({
  status: "done",
  response: {
    session: { sessionId: "s", day: 3, skill: null, score: 0.7, graded: 4 },
    lessonScore: 0.9,
    streak: { current: 4, longest: 6 },
    countedForStreak: true,
    ...over,
  },
});

function show(result: PracticeCompletion | null, o: { skill?: ReplaySkill | null; selfRated?: boolean; localScore?: number | null; onRetry?: () => void; onReplay?: () => void } = {}) {
  return render(<PracticeCompletionScreen day={3} skill={o.skill ?? null} result={result} localScore={o.localScore ?? null} selfRated={o.selfRated} onRetry={o.onRetry ?? (() => {})} onReplay={o.onReplay} />);
}

describe("PracticeCompletionScreen", () => {
  it("shows this session's score next to the unchanged original score and the streak", () => {
    show(response());
    expect(screen.getByRole("heading", { level: 1, name: "จบการเล่นซ้ำแล้ว" })).toBeInTheDocument();
    expect(score()).toHaveTextContent(/^คะแนนรอบนี้ 70%$/);
    expect(screen.getByText("คะแนนเดิมของบท 90% (ไม่เปลี่ยน)")).toBeInTheDocument();
    expect(screen.getByText("สตรีค 4 วัน")).toBeInTheDocument();
    expect(screen.getByText("นานที่สุด 6 วัน")).toBeInTheDocument();
  });

  it("both scores are rounded down: 69.9% shows as 69%, 89.5% as 89%", () => {
    show(response({ session: { sessionId: "s", day: 3, skill: null, score: 0.699, graded: 4 }, lessonScore: 0.895 }));
    expect(score()).toHaveTextContent(/^คะแนนรอบนี้ 69%$/);
    expect(screen.getByText("คะแนนเดิมของบท 89% (ไม่เปลี่ยน)")).toBeInTheDocument();
  });

  it("offers replay, practice list and home, but no next lesson", () => {
    show(response());
    expect(screen.getByRole("link", { name: "เล่นอีกครั้ง" })).toHaveAttribute("href", "/day/3");
    expect(screen.getByRole("link", { name: "กลับไปหน้าฝึกเพิ่ม" })).toHaveAttribute("href", "/practice");
    expect(screen.getByRole("link", { name: "กลับหน้าแรก" })).toHaveAttribute("href", "/");
    expect(screen.queryByText(/ไปบทถัดไป/)).not.toBeInTheDocument();
  });

  it("replays the same skill section", () => {
    show(response(), { skill: "reading" });
    expect(screen.getByRole("link", { name: "เล่นอีกครั้ง" })).toHaveAttribute("href", "/day/3?skill=reading");
  });

  it("calls onReplay instead of navigating when the player can restart itself", async () => {
    const onReplay = vi.fn();
    show(response(), { onReplay });
    await userEvent.click(screen.getByRole("link", { name: "เล่นอีกครั้ง" }));
    expect(onReplay).toHaveBeenCalledTimes(1);
  });

  it("says a skill replay does not count for the streak", () => {
    show(response({ countedForStreak: false }), { skill: "listening" });
    expect(screen.getByText("ฝึกแยกส่วนไม่นับสตรีค นับเมื่อเล่นทั้งบทจนจบ")).toBeInTheDocument();
    expect(screen.queryByText(/สตรีค 4 วัน/)).not.toBeInTheDocument();
  });

  it("says when a whole-lesson replay did not add to the streak", () => {
    show(response({ countedForStreak: false }));
    expect(screen.getByText("รอบนี้ไม่ได้นับเพิ่มในสตรีค")).toBeInTheDocument();
  });

  it("says a session without a scored exercise has no score", () => {
    show(response({ session: { sessionId: "s", day: 3, skill: "speaking", score: null, graded: 0 } }), { skill: "speaking", selfRated: true });
    expect(screen.getByText("ส่วนนี้ประเมินตัวเอง ไม่มีคะแนน")).toBeInTheDocument();
    expect(screen.queryByText(/คะแนนรอบนี้/)).not.toBeInTheDocument();
  });

  it("omits the original score line when the lesson has none", () => {
    show(response({ lessonScore: null }));
    expect(screen.queryByText(/คะแนนเดิมของบท/)).not.toBeInTheDocument();
  });

  it("falls back to the local score while saving, and says so", () => {
    show(null, { localScore: 0.5 });
    expect(score()).toHaveTextContent(/^คะแนนรอบนี้ 50%$/);
    expect(screen.getByText("กำลังบันทึก…")).toBeInTheDocument();
  });

  it("explains queued, 409, other rejection and error with a retry", async () => {
    const onRetry = vi.fn();
    const { rerender } = show({ status: "queued" }, { localScore: 1 });
    expect(screen.getByText("จะบันทึกเมื่อออนไลน์")).toBeInTheDocument();
    rerender(<PracticeCompletionScreen day={3} skill={null} result={{ status: "rejected", code: 409 }} localScore={null} onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("บทนี้ยังเล่นซ้ำไม่ได้ (ยังเรียนไม่จบ หรือไม่มีส่วนนี้)");
    rerender(<PracticeCompletionScreen day={3} skill={null} result={{ status: "rejected", code: 400 }} localScore={null} onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("บันทึกไม่สำเร็จ");
    rerender(<PracticeCompletionScreen day={3} skill={null} result={{ status: "error" }} localScore={null} onRetry={onRetry} />);
    await userEvent.click(screen.getByRole("button", { name: "ลองอีกครั้ง" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("PracticeCompletionScreen score and streak lines (skill/whole x score x counted)", () => {
  const session = (skill: ReplaySkill | null, score: number | null) => ({ sessionId: "s", day: 3, skill, score, graded: score === null ? 0 : 2 });
  const NO_ANSWERS = "ไม่มีคำตอบที่บันทึกในรอบนี้ จึงไม่นับสตรีค";
  const NO_SCORED = "รอบนี้ไม่มีข้อที่ให้คะแนน";
  const SELF_RATED = "ส่วนนี้ประเมินตัวเอง ไม่มีคะแนน";
  const BARE = "รอบนี้ไม่ได้นับเพิ่มในสตรีค";

  it("whole lesson, score, counted: score and streak", () => {
    show(response({ session: session(null, 0.7), countedForStreak: true }));
    expect(score()).toHaveTextContent(/^คะแนนรอบนี้ 70%$/);
    expect(screen.getByText(/^สตรีค 4 วัน/)).toBeInTheDocument();
  });

  it("whole lesson, score, not counted: score and the bare not-counted line", () => {
    show(response({ session: session(null, 0.7), countedForStreak: false }));
    expect(score()).toHaveTextContent(/^คะแนนรอบนี้ 70%$/);
    expect(screen.getByText(BARE)).toBeInTheDocument();
  });

  it("whole lesson, no score, counted (self-rated answers stored): says nothing was scored, still shows the streak", () => {
    show(response({ session: session(null, null), countedForStreak: true }));
    expect(screen.getByText(NO_SCORED)).toBeInTheDocument();
    expect(screen.getByText(/^สตรีค 4 วัน/)).toBeInTheDocument();
    expect(screen.queryByText(SELF_RATED)).not.toBeInTheDocument();
  });

  it("whole lesson, no score, not counted (no answer stored): honest line only, no bare line, no self-rated claim", () => {
    show(response({ session: session(null, null), countedForStreak: false }));
    expect(screen.getByText(NO_ANSWERS)).toBeInTheDocument();
    expect(screen.queryByText(BARE)).not.toBeInTheDocument();
    expect(screen.queryByText(SELF_RATED)).not.toBeInTheDocument();
    expect(screen.queryByText(/^สตรีค 4 วัน/)).not.toBeInTheDocument();
  });

  it.each([true, false])("skill, no score (counted %s): self-rated line and the skill note", (counted) => {
    show(response({ session: session("speaking", null), countedForStreak: counted }), { skill: "speaking", selfRated: true });
    expect(screen.getByText(SELF_RATED)).toBeInTheDocument();
    expect(screen.getByText("ฝึกแยกส่วนไม่นับสตรีค นับเมื่อเล่นทั้งบทจนจบ")).toBeInTheDocument();
    expect(screen.queryByText(NO_ANSWERS)).not.toBeInTheDocument();
    expect(screen.queryByText(NO_SCORED)).not.toBeInTheDocument();
  });

  it.each([true, false])("skill, score (counted %s): score and the skill note, no streak line", (counted) => {
    show(response({ session: session("reading", 0.5), countedForStreak: counted }), { skill: "reading" });
    expect(score()).toHaveTextContent(/^คะแนนรอบนี้ 50%$/);
    expect(screen.getByText("ฝึกแยกส่วนไม่นับสตรีค นับเมื่อเล่นทั้งบทจนจบ")).toBeInTheDocument();
    expect(screen.queryByText(/^สตรีค 4 วัน/)).not.toBeInTheDocument();
    expect(screen.queryByText(BARE)).not.toBeInTheDocument();
  });

  it("skill, no score and nothing self-rated (only intros, or no answer stored): does not claim self-rating", () => {
    show(response({ session: session("pronunciation", null), countedForStreak: false }), { skill: "pronunciation", selfRated: false });
    expect(screen.queryByText(SELF_RATED)).not.toBeInTheDocument();
    expect(screen.getByText("ส่วนนี้ไม่มีข้อที่ให้คะแนน")).toBeInTheDocument();
  });

  it("whole lesson still saving with no local score: does not claim self-rating, and says it is saving", () => {
    show(null, { localScore: null });
    expect(screen.queryByText(SELF_RATED)).not.toBeInTheDocument();
    expect(screen.getByText("กำลังบันทึก…")).toBeInTheDocument();
  });
});


describe("PracticeCompletionScreen for a practice set (เลือกฝึกเอง)", () => {
  const setResponse = (over: Partial<CompletePracticeResponse> = {}): CompleteResult<CompletePracticeResponse> => ({
    status: "done",
    response: { session: { sessionId: "s", day: null, skill: "reading", score: 0.5, graded: 3 }, lessonScore: null, streak: { current: 4, longest: 6 }, countedForStreak: true, ...over },
  });
  const showSet = (result: PracticeCompletion | null, n = 2, localScore: number | null = null) =>
    render(<PracticeCompletionScreen set={{ skill: "reading", n }} result={result} localScore={localScore} onRetry={() => {}} />);

  it("shows the session score and the streak, and no lesson score", () => {
    showSet(setResponse());
    expect(screen.getByRole("heading", { level: 1, name: "จบชุดฝึกแล้ว" })).toBeInTheDocument();
    expect(score()).toHaveTextContent(/^คะแนนรอบนี้ 50%$/);
    expect(screen.getByText("สตรีค 4 วัน")).toBeInTheDocument();
    expect(screen.getByText("นานที่สุด 6 วัน")).toBeInTheDocument();
    expect(screen.queryByText(/คะแนนเดิมของบท/)).not.toBeInTheDocument();
    expect(screen.queryByText(/ฝึกแยกส่วนไม่นับสตรีค/)).not.toBeInTheDocument();
  });

  it("offers another set of the same skill and the way back to the practice page, no replay of a day", () => {
    showSet(setResponse());
    expect(screen.getByRole("link", { name: "ฝึกอีกชุด" })).toHaveAttribute("href", "/practice/set?skill=reading&n=3");
    expect(screen.getByRole("link", { name: "กลับไปหน้าฝึกเพิ่ม" })).toHaveAttribute("href", "/practice");
    expect(screen.queryByRole("link", { name: "เล่นอีกครั้ง" })).not.toBeInTheDocument();
  });

  it("has no next set after the last n", () => {
    showSet(setResponse(), 99);
    expect(screen.queryByRole("link", { name: "ฝึกอีกชุด" })).not.toBeInTheDocument();
  });

  it("no scored item: the existing wording; nothing stored: says it did not count", () => {
    const { unmount } = showSet(setResponse({ session: { sessionId: "s", day: null, skill: "reading", score: null, graded: 0 } }));
    expect(screen.getByText("รอบนี้ไม่มีข้อที่ให้คะแนน")).toBeInTheDocument();
    expect(screen.getByText(/^สตรีค 4 วัน/)).toBeInTheDocument();
    unmount();
    showSet(setResponse({ session: { sessionId: "s", day: null, skill: "reading", score: null, graded: 0 }, countedForStreak: false }));
    expect(screen.getByText("ไม่มีคำตอบที่บันทึกในรอบนี้ จึงไม่นับสตรีค")).toBeInTheDocument();
  });

  it("a 409 says the set cannot be saved", () => {
    showSet({ status: "rejected", code: 409 });
    expect(screen.getByRole("alert")).toHaveTextContent("ชุดนี้บันทึกไม่ได้ ข้อในชุดไม่ตรงกับบทที่เรียนจบแล้ว");
  });

  it("falls back to the local score while saving", () => {
    showSet(null, 1, 0.75);
    expect(score()).toHaveTextContent(/^คะแนนรอบนี้ 75%$/);
    expect(screen.getByText("กำลังบันทึก…")).toBeInTheDocument();
  });
});

describe("PracticeCompletionScreen: ui-v3 variant B (design/ui-v3/mockups/practice-done.html)", () => {
  const setDone = (over: Partial<CompletePracticeResponse> = {}): PracticeCompletion => ({
    status: "done",
    response: { session: { sessionId: "s", day: null, skill: "reading", score: 0.5, graded: 3 }, lessonScore: null, streak: { current: 4, longest: 6 }, countedForStreak: true, ...over },
  });
  const showSet = (result: PracticeCompletion | null, localScore: number | null = null) =>
    render(<PracticeCompletionScreen set={{ skill: "reading", n: 1 }} result={result} localScore={localScore} onRetry={() => {}} />);

  it.each([
    [0, "0%"],
    [1, "100%"],
    [0.429, "42%"],
  ])("set score %f: the ring shows it as text inside; the drawing is hidden from screen readers", (value, shown) => {
    const { container } = showSet(setDone({ session: { sessionId: "s", day: null, skill: "reading", score: value, graded: 3 } }));
    expect(score()).toHaveTextContent(new RegExp(`^คะแนนรอบนี้ ${shown}$`));
    expect(container.querySelector("main svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("ring, then the h1, then the streak in two lines", () => {
    showSet(setDone());
    const h1 = screen.getByRole("heading", { level: 1, name: "จบชุดฝึกแล้ว" });
    expect(before(score(), h1)).toBe(true);
    expect(before(h1, screen.getByText("สตรีค 4 วัน"))).toBe(true);
    expect(screen.getByText("สตรีค 4 วัน").className).toMatch(/\bwhitespace-nowrap\b/);
    expect(screen.getByText("นานที่สุด 6 วัน").className).toMatch(/\bwhitespace-nowrap\b/);
  });

  it("no score: no ring, the quiet ✓ and the existing no-score line", () => {
    const { container } = showSet(setDone({ session: { sessionId: "s", day: null, skill: "reading", score: null, graded: 0 } }));
    expect(screen.queryByTestId("score")).toBeNull();
    expect(container.querySelector("circle")).toBeNull();
    expect(screen.getByText("✓").closest("[aria-hidden=true]")).not.toBeNull();
    expect(screen.getByText("รอบนี้ไม่มีข้อที่ให้คะแนน")).toBeInTheDocument();
  });

  it("a replay keeps every line: this round's score, the unchanged lesson score, the skill note", () => {
    render(<PracticeCompletionScreen day={3} skill="reading" result={response({ session: { sessionId: "s", day: 3, skill: "reading", score: 0.6, graded: 2 } })} localScore={null} onRetry={() => {}} />);
    expect(score()).toHaveTextContent(/^คะแนนรอบนี้ 60%$/);
    expect(screen.getByText("คะแนนเดิมของบท 90% (ไม่เปลี่ยน)")).toBeInTheDocument();
    expect(screen.getByText("ฝึกแยกส่วนไม่นับสตรีค นับเมื่อเล่นทั้งบทจนจบ")).toBeInTheDocument();
  });

  const STATES: [string, () => ReturnType<typeof render>][] = [
    ["set done", () => showSet(setDone())],
    ["set saving", () => showSet(null, 0.5)],
    ["set queued", () => showSet({ status: "queued" }, 0.5)],
    ["set 409", () => showSet({ status: "rejected", code: 409 })],
    ["set error", () => showSet({ status: "error" })],
    ["set nothing stored", () => showSet(setDone({ session: { sessionId: "s", day: null, skill: "reading", score: null, graded: 0 }, countedForStreak: false }))],
    ["replay whole", () => show(response())],
    ["replay skill self-rated", () => show(response({ session: { sessionId: "s", day: 3, skill: "speaking", score: null, graded: 0 } }), { skill: "speaking", selfRated: true })],
  ];

  it.each(STATES)("ui-v3 system (%s): Thai never under 14px, line height not under 1.4, two radii, borders only on tappables, 44px targets", (_n, draw) => {
    const { container } = draw();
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

  it("long Thai lines wrap (no nowrap or truncation on them)", () => {
    showSet(setDone({ session: { sessionId: "s", day: null, skill: "reading", score: null, graded: 0 }, countedForStreak: false }));
    expect(screen.getByText("ไม่มีคำตอบที่บันทึกในรอบนี้ จึงไม่นับสตรีค").className).not.toMatch(/\bwhitespace-nowrap\b|\btruncate\b/);
  });
});
