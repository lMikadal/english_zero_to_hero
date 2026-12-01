import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_ROLEPLAY_REPLY_CHARS } from "@/lib/answers/roleplay";
import { attemptAnswerSchema } from "@/lib/attempts/contract";
import { gradeExercise } from "@/lib/answers/grade";
import type { ExerciseOf } from "@/lib/content/schema";
import { missingLangEn, thaiUnderEn } from "./a11y-check";
import { Roleplay } from "./Roleplay";
import { fakeAudio, renderWithAudio } from "./test-helpers";
import { TAP_GUARD_MS, tapClock } from "./ui/tap-guard";

// The component ignores a tap that follows an answer too closely (a double tap). Tests tap as fast as they can, so the clock
// the guard reads moves a full second every time it is read; a test about the guard itself stops it (`clock.step = 0`).
const clock = { t: 0, step: 1000 };
beforeEach(() => {
  clock.step = 1000;
  vi.spyOn(tapClock, "now").mockImplementation(() => (clock.t += clock.step));
});

const exercise: ExerciseOf<"roleplay"> = {
  id: "d151-speak-04", type: "roleplay", instruction: { th: "ฝึกสนทนา: สั่งกาแฟ" },
  scenario: { en: "You are at a coffee shop.", th: "คุณอยู่ที่ร้านกาแฟ" }, aiRole: "a friendly barista",
  goals: [{ en: "Order a drink", th: "สั่งเครื่องดื่ม" }, { en: "Ask the price", th: "ถามราคา" }],
  turns: [
    { partner: { en: "Hello! What would you like?", th: "สวัสดีค่ะ รับอะไรดีคะ" }, sample: { en: "I'd like an iced coffee, please.", th: "ขอกาแฟเย็นหนึ่งแก้วครับ" }, hint: { th: "บอกเครื่องดื่มที่อยากได้" } },
    { partner: { en: "Sure. Anything else?" }, sample: { en: "No, thank you. How much is it?", th: "ไม่แล้วครับ ราคาเท่าไหร่ครับ" } },
    { partner: { en: "It's sixty baht." }, sample: { en: "Here you are. Thank you!", th: "นี่ครับ ขอบคุณครับ" } },
  ],
};
const props = () => ({ exercise, vocab: {}, onAnswer: vi.fn(), onContinue: vi.fn() });
const said = () => screen.getByRole("button", { name: "พูดแล้ว" });
const typeInstead = () => screen.getByRole("button", { name: "พิมพ์แทน" });
const box = () => screen.getByRole("textbox", { name: "พิมพ์คำตอบของคุณ" });
const goals = () => screen.getByRole("group", { name: "ทำได้ตามเป้าหมายไหม" });
const reply = (n: number) => screen.getByRole("group", { name: `คำตอบของคุณ ตาที่ ${n}` });

describe("Roleplay (scripted, no AI)", () => {
  it("starts with the scenario and the partner's first line (with its hint); later lines and samples are not there yet", () => {
    renderWithAudio(<Roleplay {...props()} />, fakeAudio(true));
    expect(screen.getByText("คุณอยู่ที่ร้านกาแฟ")).toBeInTheDocument();
    expect(screen.getByText("Hello! What would you like?")).toBeInTheDocument();
    expect(screen.getByText("บอกเครื่องดื่มที่อยากได้")).toBeInTheDocument();
    expect(screen.getByText("ตาที่ 1 / 3")).toBeInTheDocument();
    expect(screen.queryByText("Sure. Anything else?")).toBeNull();
    expect(screen.queryByText("I'd like an iced coffee, please.")).toBeNull();
  });

  it("the partner's line can be heard; with no English voice it is text only and the conversation still works", async () => {
    const audio = fakeAudio(true);
    const first = renderWithAudio(<Roleplay {...props()} />, audio);
    await userEvent.click(await screen.findByRole("button", { name: "ฟัง Hello! What would you like?" }));
    expect(audio.played).toEqual(["Hello! What would you like?"]);
    first.unmount();
    const p = props();
    renderWithAudio(<Roleplay {...p} />, fakeAudio(false));
    expect(await screen.findByText("Hello! What would you like?")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /ฟัง/ })).toBeNull();
    for (let i = 0; i < 3; i++) await userEvent.click(said());
    await userEvent.click(screen.getByRole("button", { name: "บันทึกผล" }));
    expect(p.onAnswer).toHaveBeenCalledTimes(1);
    expect(p.onContinue).not.toHaveBeenCalled(); // never skipped for the lack of a voice
  });

  it("only the line being answered has listen buttons, and they play that line", async () => {
    const audio = fakeAudio(true);
    renderWithAudio(<Roleplay {...props()} />, audio);
    await userEvent.click(said());
    expect(screen.queryByRole("button", { name: "ฟัง Hello! What would you like?" })).toBeNull();
    await userEvent.click(await screen.findByRole("button", { name: "ฟัง Sure. Anything else?" }));
    expect(audio.played).toEqual(["Sure. Anything else?"]);
  });

  it("พูดแล้ว: the sample reply of that turn appears and the partner's next line follows; one tap per turn", async () => {
    renderWithAudio(<Roleplay {...props()} />, fakeAudio(true));
    await userEvent.click(said());
    expect(within(reply(1)).getByText("(พูดตอบแล้ว)")).toBeInTheDocument();
    expect(within(reply(1)).getByText("I'd like an iced coffee, please.")).toBeInTheDocument();
    expect(within(reply(1)).getByText("ขอกาแฟเย็นหนึ่งแก้วครับ")).toBeInTheDocument();
    expect(screen.getByText("Sure. Anything else?")).toBeInTheDocument();
    expect(screen.getByText("ตาที่ 2 / 3")).toBeInTheDocument();
    expect(screen.getByText("ตอบคู่สนทนาเป็นภาษาอังกฤษ")).toBeInTheDocument(); // a turn without its own hint
    expect(screen.queryByText("It's sixty baht.")).toBeNull();
  });

  it("พิมพ์แทน: a text box; empty or blank cannot be sent; what was typed is kept in the conversation", async () => {
    renderWithAudio(<Roleplay {...props()} />, fakeAudio(true));
    await userEvent.click(typeInstead());
    expect(document.activeElement).toBe(box());
    const send = screen.getByRole("button", { name: "ส่ง" });
    expect(send).toBeDisabled();
    await userEvent.type(box(), "   ");
    expect(send).toBeDisabled();
    await userEvent.clear(box());
    await userEvent.type(box(), "Iced coffee please");
    await userEvent.click(send);
    expect(within(reply(1)).getByText("Iced coffee please")).toBeInTheDocument();
    expect(within(reply(1)).getByText("I'd like an iced coffee, please.")).toBeInTheDocument();
    expect(screen.getByText("ตาที่ 2 / 3")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull(); // the next turn starts with the two buttons again
    expect(said()).toBeInTheDocument();
  });

  it("the box keeps the learner's OWN writing: spellcheck, autocorrect and automatic capitals are off; the length is capped", async () => {
    renderWithAudio(<Roleplay {...props()} />, fakeAudio(true));
    await userEvent.click(typeInstead());
    expect(box()).toHaveAttribute("spellcheck", "false");
    expect(box()).toHaveAttribute("autocorrect", "off");
    expect(box()).toHaveAttribute("autocapitalize", "none");
    expect(box()).toHaveAttribute("autocomplete", "off");
    expect(box()).toHaveAttribute("lang", "en");
    expect(box()).toHaveAttribute("maxlength", String(MAX_ROLEPLAY_REPLY_CHARS));
  });

  it("what the learner typed is shown as text, never as markup", async () => {
    const view = renderWithAudio(<Roleplay {...props()} />, fakeAudio(true));
    await userEvent.click(typeInstead());
    await userEvent.type(box(), "<img src=x onerror=alert(1)><b>hi</b>");
    await userEvent.click(screen.getByRole("button", { name: "ส่ง" }));
    expect(within(reply(1)).getByText("<img src=x onerror=alert(1)><b>hi</b>")).toBeInTheDocument();
    expect(view.container.querySelector("img, b")).toBeNull();
  });

  it("after each answer, focus moves to the reply that just appeared (a named group, script-only stop, no ring), not to <body>", async () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    try {
      renderWithAudio(<Roleplay {...props()} />, fakeAudio(true));
      await userEvent.click(said());
      expect(document.activeElement).toBe(reply(1));
      expect(reply(1)).toHaveAttribute("tabindex", "-1");
      expect(reply(1).className).toContain("outline-none");
      expect(focus.mock.calls.at(-1)).toEqual([{ preventScroll: true }]); // the scrolling is measured, below
      await userEvent.click(typeInstead());
      await userEvent.type(box(), "No{Enter}");
      expect(document.activeElement).toBe(reply(2));
      await userEvent.click(said());
      expect(document.activeElement).toBe(reply(3)); // the last one: the goals checklist is what follows it
      await userEvent.tab();
      expect(document.activeElement).toBe(within(goals()).getAllByRole("checkbox")[0]);
    } finally {
      focus.mockRestore();
    }
  });

  it("ticking a goal does not pull focus back to the conversation", async () => {
    renderWithAudio(<Roleplay {...props()} />, fakeAudio(true));
    for (let i = 0; i < 3; i++) await userEvent.click(said());
    const first = within(goals()).getAllByRole("checkbox")[0];
    await userEvent.click(first);
    expect(document.activeElement).toBe(first);
  });

  // Measured on a 360x740 phone: a reply and the next line add ~300px, so the two buttons land under the sticky action bar.
  it("after each answer the next action is scrolled above the action bar when it is below it, and the page is left alone when it is not", async () => {
    const scrollBy = vi.fn();
    vi.stubGlobal("scrollBy", scrollBy);
    Object.defineProperty(window, "innerHeight", { value: 740, configurable: true });
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect");
    try {
      rect.mockReturnValue({ bottom: 900, top: 800, left: 0, right: 0, width: 0, height: 100, x: 0, y: 800, toJSON: () => ({}) });
      renderWithAudio(<Roleplay {...props()} />, fakeAudio(true));
      expect(scrollBy).not.toHaveBeenCalled(); // not on the first render: the player shows a new step from the top
      await userEvent.click(said());
      expect(scrollBy).toHaveBeenCalledTimes(1);
      const [arg] = scrollBy.mock.calls[0] as [{ top: number }];
      expect(arg.top).toBeGreaterThanOrEqual(900 - 740);
      expect(arg.top).toBeLessThanOrEqual(900 - 740 + 64);
      scrollBy.mockClear();
      rect.mockReturnValue({ bottom: 600, top: 500, left: 0, right: 0, width: 0, height: 100, x: 0, y: 500, toJSON: () => ({}) });
      await userEvent.click(said());
      expect(scrollBy).not.toHaveBeenCalled();
      // the last answer brings the goals and "บันทึกผล" into view the same way
      rect.mockReturnValue({ bottom: 1000, top: 800, left: 0, right: 0, width: 0, height: 200, x: 0, y: 800, toJSON: () => ({}) });
      await userEvent.click(said());
      expect(scrollBy).toHaveBeenCalledTimes(1);
    } finally {
      rect.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("with the keyboard up, opening the text box brings it above the keyboard", async () => {
    const scrollBy = vi.fn();
    vi.stubGlobal("scrollBy", scrollBy);
    Object.defineProperty(window, "innerHeight", { value: 440, configurable: true });
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect");
    try {
      renderWithAudio(<Roleplay {...props()} />, fakeAudio(true));
      rect.mockReturnValue({ bottom: 550, top: 450, left: 0, right: 0, width: 0, height: 100, x: 0, y: 450, toJSON: () => ({}) });
      await userEvent.click(typeInstead());
      expect(scrollBy).toHaveBeenCalled();
      expect((scrollBy.mock.calls[0] as [{ top: number }])[0].top).toBeGreaterThanOrEqual(550 - 440);
    } finally {
      rect.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  // Review of PR #96 (S1): after an answer the two buttons of the next turn appear where the old ones were, so the second tap
  // of a double tap answered a turn whose partner line the learner had not even seen.
  describe("one tap answers one turn", () => {
    it("a double tap on พูดแล้ว answers one turn, not two", async () => {
      renderWithAudio(<Roleplay {...props()} />, fakeAudio(true));
      clock.step = 0;
      await userEvent.dblClick(said());
      expect(screen.getAllByRole("group", { name: /^คำตอบของคุณ ตาที่/ })).toHaveLength(1);
      expect(screen.getByText("ตาที่ 2 / 3")).toBeInTheDocument();
    });

    it(`a tap on the NEW buttons within ${TAP_GUARD_MS} ms of an answer is ignored (both buttons); a deliberate tap after that works`, async () => {
      renderWithAudio(<Roleplay {...props()} />, fakeAudio(true));
      clock.step = 0;
      await userEvent.click(said());
      await userEvent.click(said()); // queried again: the button of turn 2
      clock.t += TAP_GUARD_MS - 1;
      await userEvent.click(said());
      await userEvent.click(typeInstead());
      expect(screen.queryByRole("textbox")).toBeNull();
      expect(screen.getAllByRole("group", { name: /^คำตอบของคุณ ตาที่/ })).toHaveLength(1);
      clock.t += 1;
      await userEvent.click(said());
      expect(reply(2)).toBeInTheDocument();
      expect(screen.getByText("ตาที่ 3 / 3")).toBeInTheDocument();
    });

    it("the same after a typed answer (ส่ง, or Enter held down): the next turn is not answered by the same gesture", async () => {
      renderWithAudio(<Roleplay {...props()} />, fakeAudio(true));
      await userEvent.click(typeInstead());
      clock.step = 0;
      await userEvent.type(box(), "Coffee{Enter}");
      await userEvent.click(said());
      await userEvent.click(typeInstead());
      expect(screen.getAllByRole("group", { name: /^คำตอบของคุณ ตาที่/ })).toHaveLength(1);
      expect(screen.queryByRole("textbox")).toBeNull();
    });

    it("a key held down on พูดแล้ว or พิมพ์แทน does not repeat the press", () => {
      renderWithAudio(<Roleplay {...props()} />, fakeAudio(true));
      for (const button of [said(), typeInstead()]) {
        expect(fireEvent.keyDown(button, { key: "Enter", repeat: true })).toBe(false); // default prevented
        expect(fireEvent.keyDown(button, { key: " ", repeat: true })).toBe(false);
        expect(fireEvent.keyDown(button, { key: "Enter" })).toBe(true);
      }
    });
  });

  // Owner's decision (2026-12-01, "เพิ่มปุ่มย้อน"): "พิมพ์แทน" is not a one-way door.
  describe("ย้อนกลับ: from the text box back to the two buttons of that turn", () => {
    const back = () => screen.getByRole("button", { name: "ย้อนกลับ" });

    it("is there only while the text box is open: not before, not after the turn is answered, not at the goals", async () => {
      renderWithAudio(<Roleplay {...props()} />, fakeAudio(true));
      expect(screen.queryByRole("button", { name: "ย้อนกลับ" })).toBeNull();
      await userEvent.click(typeInstead());
      expect(back()).toHaveAttribute("type", "button"); // never submits the reply
      expect(back().className).toContain("min-h-11"); // 44px touch target
      await userEvent.type(box(), "Coffee{Enter}");
      expect(screen.queryByRole("button", { name: "ย้อนกลับ" })).toBeNull();
      for (let i = 0; i < 2; i++) await userEvent.click(said());
      expect(screen.queryByRole("button", { name: "ย้อนกลับ" })).toBeNull();
    });

    it("comes after ส่ง in the page, so it is not what Enter or the first tap reaches", async () => {
      renderWithAudio(<Roleplay {...props()} />, fakeAudio(true));
      await userEvent.click(typeInstead());
      const send = screen.getByRole("button", { name: "ส่ง" });
      expect(send.compareDocumentPosition(back()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(send.closest("form")!.contains(back())).toBe(false);
    });

    it("returns to พูดแล้ว / พิมพ์แทน with focus on พูดแล้ว, answers nothing and throws the draft away", async () => {
      const p = props();
      renderWithAudio(<Roleplay {...p} />, fakeAudio(true));
      await userEvent.click(typeInstead());
      await userEvent.type(box(), "Iced cof");
      await userEvent.click(back());
      expect(screen.queryByRole("textbox")).toBeNull();
      expect(document.activeElement).toBe(said());
      expect(typeInstead()).toBeInTheDocument();
      expect(screen.getByText("ตาที่ 1 / 3")).toBeInTheDocument();
      expect(screen.queryByRole("group", { name: /^คำตอบของคุณ ตาที่/ })).toBeNull();
      expect(screen.queryByText("Iced cof")).toBeNull();
      await userEvent.click(typeInstead());
      expect(box()).toHaveValue(""); // the draft is gone, not kept for later
      expect(p.onAnswer).not.toHaveBeenCalled();
    });

    it("the turn can then be answered aloud and is stored as spoken", async () => {
      const p = props();
      renderWithAudio(<Roleplay {...p} />, fakeAudio(true));
      await userEvent.click(typeInstead());
      await userEvent.type(box(), "Iced cof");
      await userEvent.click(back());
      for (let i = 0; i < 3; i++) await userEvent.click(said());
      expect(within(reply(1)).getByText("(พูดตอบแล้ว)")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "บันทึกผล" }));
      expect(p.onAnswer).toHaveBeenCalledWith({ kind: "roleplay", turns: [{ mode: "spoken" }, { mode: "spoken" }, { mode: "spoken" }], goals: [false, false] });
    });

    it("a double tap on ย้อนกลับ does not answer the turn: พูดแล้ว appears under the finger and ignores that tap", async () => {
      renderWithAudio(<Roleplay {...props()} />, fakeAudio(true));
      await userEvent.click(typeInstead());
      clock.step = 0;
      await userEvent.click(back());
      await userEvent.click(said());
      expect(screen.queryByRole("group", { name: /^คำตอบของคุณ ตาที่/ })).toBeNull();
      clock.t += TAP_GUARD_MS;
      await userEvent.click(said());
      expect(reply(1)).toBeInTheDocument();
    });
  });

  it("after the last turn: the goals as a checklist, none ticked; nothing is sent until the learner saves it", async () => {
    const p = props();
    renderWithAudio(<Roleplay {...p} />, fakeAudio(true));
    for (let i = 0; i < 3; i++) await userEvent.click(said());
    expect(screen.queryByRole("button", { name: "พูดแล้ว" })).toBeNull();
    expect(screen.queryByText(/ตาที่ \d \/ 3/)).toBeNull();
    const boxes = within(goals()).getAllByRole("checkbox");
    expect(boxes.map((g) => g.closest("label")?.textContent)).toEqual([expect.stringContaining("สั่งเครื่องดื่ม"), expect.stringContaining("ถามราคา")]);
    expect(boxes.every((g) => !(g as HTMLInputElement).checked)).toBe(true);
    expect(p.onAnswer).not.toHaveBeenCalled();
  });

  it("one attempt for the whole exercise: how each turn was answered (with the trimmed text when typed) and which goals were ticked", async () => {
    const p = props();
    renderWithAudio(<Roleplay {...p} />, fakeAudio(true));
    await userEvent.click(said());
    await userEvent.click(typeInstead());
    await userEvent.type(box(), " How much? ");
    await userEvent.click(screen.getByRole("button", { name: "ส่ง" }));
    await userEvent.click(said());
    await userEvent.click(within(goals()).getAllByRole("checkbox")[0]);
    const save = screen.getByRole("button", { name: "บันทึกผล" });
    await userEvent.click(save);
    await userEvent.click(save).catch(() => {});
    expect(p.onAnswer).toHaveBeenCalledTimes(1);
    const answer = p.onAnswer.mock.calls[0][0];
    expect(answer).toEqual({ kind: "roleplay", turns: [{ mode: "spoken" }, { mode: "typed", text: "How much?" }, { mode: "spoken" }], goals: [true, false] });
    // what the component sends is what the contract and the grader (device and server) accept
    expect(attemptAnswerSchema.safeParse(answer).success).toBe(true);
    expect(gradeExercise(exercise, answer)).toEqual({ correct: false, score: null });
  });

  it("with a result the checklist is locked and the save button is gone", async () => {
    const p = props();
    const view = renderWithAudio(<Roleplay {...p} />, fakeAudio(true));
    for (let i = 0; i < 3; i++) await userEvent.click(said());
    await userEvent.click(screen.getByRole("button", { name: "บันทึกผล" }));
    view.rerender(<Roleplay {...p} result={{ correct: false, score: null }} />);
    expect(screen.queryByRole("button", { name: "บันทึกผล" })).toBeNull();
    expect(within(goals()).getAllByRole("checkbox").every((g) => (g as HTMLInputElement).disabled)).toBe(true);
  });

  it("a roleplay without turns that reaches the component anyway can be skipped, never answered", async () => {
    const p = props();
    renderWithAudio(<Roleplay {...p} exercise={{ ...exercise, turns: undefined }} />, fakeAudio(true));
    await userEvent.click(screen.getByRole("button", { name: "ข้าม" }));
    expect(p.onContinue).toHaveBeenCalledTimes(1);
    expect(p.onAnswer).not.toHaveBeenCalled();
  });

  it("language marks: English lines are lang=en, Thai is not", async () => {
    const view = renderWithAudio(<Roleplay {...props()} />, fakeAudio(true));
    await userEvent.click(typeInstead());
    await userEvent.type(box(), "Coffee{Enter}");
    for (let i = 0; i < 2; i++) await userEvent.click(said());
    expect(missingLangEn(view.container)).toEqual([]);
    expect(thaiUnderEn(view.container)).toEqual([]);
  });
});
