// "ให้ AI ตรวจ" (docs/plans/ai-plan.md 2, 3.6, 3.9, PR 6): advice only, never queued, one request at a time, plain text.
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import type { WritingFeedback } from "@/lib/ai/writing/schema";
import type { FeedbackOutcome, SendWritingFeedback } from "@/lib/writing-feedback/client";
import { WRITING_FEEDBACK_ERROR_CODES } from "@/lib/writing-feedback/contract";
import { missingLangEn, thaiUnderEn } from "../a11y-check";
import { AiFeedback } from "./AiFeedback";
import { AiContext, type AiWriting } from "./ai-context";

const ID = "d007-write-01";
const TEXT = "I eats rice every day.";
const fixed: WritingFeedback = {
  inputIssue: "none",
  errors: [{ original: "eats", fix: "eat", type: "grammar", explainTh: "ประธาน I ใช้กริยา eat ไม่เติม s" }],
  corrected: "I eat rice every day.",
  verdict: "minor_errors",
  praiseTh: "เขียนเรื่องกินข้าวได้ชัดเจนดี",
};

/** A sender whose answers the test releases by hand. */
function deferredSend() {
  const calls: { req: Parameters<SendWritingFeedback>[0]; signal: AbortSignal; resolve(o: FeedbackOutcome): void }[] = [];
  const send = vi.fn<SendWritingFeedback>((req, signal) => new Promise((resolve) => { calls.push({ req, signal, resolve }); }));
  return { send, calls };
}

function renderAi(ui: ReactElement, ai: Partial<AiWriting> & { send: SendWritingFeedback }) {
  const value: AiWriting = { online: () => true, ...ai };
  const wrap = (el: ReactElement) => <AiContext.Provider value={{ writing: value, conversation: null }}>{el}</AiContext.Provider>;
  const out = render(wrap(ui));
  return { ...out, rerender: (el: ReactElement) => out.rerender(wrap(el)) };
}
const button = () => screen.getByRole("button", { name: "ให้ AI ตรวจ" });
const live = () => screen.getByTestId("ai-live");

async function answer(d: ReturnType<typeof deferredSend>, outcome: FeedbackOutcome, i = d.calls.length - 1) {
  await act(async () => { d.calls[i].resolve(outcome); });
}

describe("AiFeedback", () => {
  it("renders nothing without the server's flag (no provider), before the answer is submitted, or with nothing written", () => {
    const { container, rerender } = render(<AiFeedback exerciseId={ID} text={TEXT} ready />);
    expect(container.innerHTML).toBe("");
    const d = deferredSend();
    const r = renderAi(<AiFeedback exerciseId={ID} text={TEXT} ready={false} />, { send: d.send });
    expect(r.container.innerHTML).toBe("");
    r.rerender(<AiFeedback exerciseId={ID} text="   " ready />);
    expect(r.container.innerHTML).toBe("");
    rerender(<AiFeedback exerciseId={ID} text={TEXT} ready={false} />);
    expect(d.send).not.toHaveBeenCalled();
  });

  it("idle: a secondary button and the fixed line that this is AI advice, may be wrong, and is not scored", () => {
    renderAi(<AiFeedback exerciseId={ID} text={TEXT} ready />, { send: deferredSend().send });
    expect(button()).toBeEnabled();
    expect(button().className).toContain("border-line"); // secondary, not the accent of the screen's main action
    expect(button().className).not.toContain("bg-accent");
    expect(screen.getByText(/คำแนะนำจาก/)).toHaveTextContent("คำแนะนำจาก AI อาจผิดได้ ไม่นับคะแนน");
  });

  it("loading: the button is disabled and says กำลังตรวจ…; a double tap sends one request", async () => {
    const d = deferredSend();
    renderAi(<AiFeedback exerciseId={ID} text={` ${TEXT} `} ready />, { send: d.send });
    const b = button();
    fireEvent.click(b);
    fireEvent.click(b);
    expect(d.send).toHaveBeenCalledTimes(1);
    expect(d.calls[0].req).toEqual({ day: 7, exerciseId: ID, text: TEXT });
    const busy = screen.getByRole("button", { name: "กำลังตรวจ…" });
    expect(busy).toBeDisabled();
    fireEvent.click(busy);
    expect(d.send).toHaveBeenCalledTimes(1);
    expect(live()).toHaveTextContent("กำลังตรวจ");
  });

  it("result: verdict, corrected sentence in English, each error (original → fix, Thai explanation), praise; announced", async () => {
    const d = deferredSend();
    const { container } = renderAi(<AiFeedback exerciseId={ID} text={TEXT} ready />, { send: d.send });
    fireEvent.click(button());
    await answer(d, { kind: "ok", feedback: fixed });
    const block = screen.getByRole("region", { name: "ผลตรวจจาก AI" });
    expect(block).toHaveTextContent("มีจุดเล็กๆ ที่ควรแก้");
    const corrected = screen.getByText("I eat rice every day.");
    expect(corrected).toHaveAttribute("lang", "en");
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("eats");
    expect(items[0]).toHaveTextContent("แก้เป็น");
    expect(items[0]).toHaveTextContent("ไวยากรณ์");
    expect(items[0]).toHaveTextContent("ประธาน I ใช้กริยา eat ไม่เติม s");
    expect(screen.getByText("เขียนเรื่องกินข้าวได้ชัดเจนดี")).toBeInTheDocument();
    expect(live()).toHaveTextContent("มีจุดเล็กๆ ที่ควรแก้");
    expect(missingLangEn(container)).toEqual([]);
    expect(thaiUnderEn(container)).toEqual([]);
    expect(block.className).toContain("rounded-[20px]");
    expect(block.className).toContain("break-words");
  });

  it("a correct verdict says nothing needs fixing and does not repeat the sentence", async () => {
    const d = deferredSend();
    renderAi(<AiFeedback exerciseId={ID} text="I eat rice." ready />, { send: d.send });
    fireEvent.click(button());
    await answer(d, { kind: "ok", feedback: { inputIssue: "none", errors: [], corrected: "I eat rice.", verdict: "correct", praiseTh: "ดีมาก" } });
    expect(screen.getByRole("region", { name: "ผลตรวจจาก AI" })).toHaveTextContent("AI ไม่พบจุดที่ต้องแก้");
    expect(screen.queryByText("I eat rice.")).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it.each([
    ["empty", "ไม่มีข้อความให้ตรวจ"],
    ["not_english", "ข้อความไม่ใช่ภาษาอังกฤษ"],
    ["inappropriate", "ข้อความมีคำที่ไม่เหมาะสม"],
  ] as const)("not_checked (%s) says it could not check, and why", async (issue, why) => {
    const d = deferredSend();
    renderAi(<AiFeedback exerciseId={ID} text="ฉันกินข้าว" ready />, { send: d.send });
    fireEvent.click(button());
    await answer(d, { kind: "ok", feedback: { inputIssue: issue, errors: [], corrected: "", verdict: "not_checked", praiseTh: "" } });
    expect(screen.getByRole("region", { name: "ผลตรวจจาก AI" })).toHaveTextContent(`AI ตรวจข้อความนี้ไม่ได้: ${why}`);
  });

  it("off_topic is still checked, with a line that the answer does not quite fit the task", async () => {
    const d = deferredSend();
    renderAi(<AiFeedback exerciseId={ID} text="I like cats." ready />, { send: d.send });
    fireEvent.click(button());
    await answer(d, { kind: "ok", feedback: { inputIssue: "off_topic", errors: [], corrected: "I like cats.", verdict: "correct", praiseTh: "" } });
    expect(screen.getByRole("region", { name: "ผลตรวจจาก AI" })).toHaveTextContent("คำตอบนี้ไม่ค่อยตรงกับโจทย์");
  });

  it("an error whose fix is empty (a word to remove) says ตัดออก", async () => {
    const d = deferredSend();
    renderAi(<AiFeedback exerciseId={ID} text="I am go home." ready />, { send: d.send });
    fireEvent.click(button());
    await answer(d, { kind: "ok", feedback: { inputIssue: "none", errors: [{ original: "am", fix: "", type: "extra_word", explainTh: "ไม่ต้องมี am" }], corrected: "I go home.", verdict: "minor_errors", praiseTh: "" } });
    expect(screen.getByRole("listitem")).toHaveTextContent("ตัดออก");
    expect(screen.getByRole("listitem")).toHaveTextContent("คำเกิน");
  });

  it("every string from the model is plain text: markup is shown, never parsed", async () => {
    const evil = '<img src=x onerror="window.__pwned=1">';
    const d = deferredSend();
    const { container } = renderAi(<AiFeedback exerciseId={ID} text={TEXT} ready />, { send: d.send });
    fireEvent.click(button());
    await answer(d, { kind: "ok", feedback: {
      inputIssue: "none", errors: [{ original: evil, fix: `${evil}!`, type: "grammar", explainTh: `อธิบาย ${evil}` }],
      corrected: evil, verdict: "needs_work", praiseTh: `ชม ${evil}`,
    } });
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("[onerror]")).toBeNull();
    expect(container.textContent).toContain(evil);
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
  });

  it("after a result the button is gone for the same text (tapping again costs again) and comes back when the text changes", async () => {
    const d = deferredSend();
    const { rerender } = renderAi(<AiFeedback exerciseId={ID} text={TEXT} ready />, { send: d.send });
    fireEvent.click(button());
    await answer(d, { kind: "ok", feedback: fixed });
    expect(screen.queryByRole("button", { name: "ให้ AI ตรวจ" })).toBeNull();
    rerender(<AiFeedback exerciseId={ID} text={`${TEXT} `} ready />); // only spaces changed: the same text to the route
    expect(screen.queryByRole("button", { name: "ให้ AI ตรวจ" })).toBeNull();
    rerender(<AiFeedback exerciseId={ID} text="I eat rice every day." ready />);
    expect(button()).toBeEnabled();
  });

  it("if the button had focus when it went away, focus goes to the result (never to the page); otherwise focus is not moved", async () => {
    const d = deferredSend();
    renderAi(<AiFeedback exerciseId={ID} text={TEXT} ready />, { send: d.send });
    button().focus();
    fireEvent.click(button());
    await answer(d, { kind: "ok", feedback: fixed });
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "ผลตรวจจาก AI" }));
  });

  it("does not move focus when it was elsewhere", async () => {
    const d = deferredSend();
    render(<><input aria-label="other" /></>);
    renderAi(<AiFeedback exerciseId={ID} text={TEXT} ready />, { send: d.send });
    fireEvent.click(button());
    const other = screen.getByRole("textbox", { name: "other" });
    other.focus();
    await answer(d, { kind: "ok", feedback: fixed });
    expect(document.activeElement).toBe(other);
  });

  it.each(WRITING_FEEDBACK_ERROR_CODES)("error %s shows its Thai message (announced)", async (code) => {
    const d = deferredSend();
    renderAi(<AiFeedback exerciseId={ID} text={TEXT} ready />, { send: d.send });
    fireEvent.click(button());
    await answer(d, { kind: "error", code });
    const msg = screen.getByTestId("ai-error");
    expect(msg.textContent).toMatch(/[฀-๿]/);
    expect(live()).toHaveTextContent(msg.textContent!);
  });

  it("a retryable error offers ลองใหม่, which sends again", async () => {
    const d = deferredSend();
    renderAi(<AiFeedback exerciseId={ID} text={TEXT} ready />, { send: d.send });
    fireEvent.click(button());
    await answer(d, { kind: "error", code: "ai_unavailable" });
    expect(screen.getByTestId("ai-error")).toHaveTextContent("ติดต่อ AI ไม่ได้ ลองใหม่อีกครั้ง");
    fireEvent.click(screen.getByRole("button", { name: "ลองใหม่" }));
    expect(d.send).toHaveBeenCalledTimes(2);
    await answer(d, { kind: "ok", feedback: fixed });
    expect(screen.queryByTestId("ai-error")).toBeNull();
    expect(screen.getByRole("region", { name: "ผลตรวจจาก AI" })).toBeInTheDocument();
  });

  it("ai_busy with Retry-After says when to try again", async () => {
    const d = deferredSend();
    renderAi(<AiFeedback exerciseId={ID} text={TEXT} ready />, { send: d.send });
    fireEvent.click(button());
    await answer(d, { kind: "error", code: "ai_busy", retryAfterSeconds: 300 });
    expect(screen.getByTestId("ai-error")).toHaveTextContent("AI ไม่ว่างตอนนี้ ลองใหม่ได้ในอีก 5 นาที");
    expect(screen.getByRole("button", { name: "ลองใหม่" })).toBeEnabled();
  });

  it("an error that trying again cannot fix offers no button (ai_billing, ai_not_configured)", async () => {
    for (const code of ["ai_billing", "ai_not_configured", "ai_cap_reached", "locked_day"] as const) {
      const d = deferredSend();
      const { unmount, container } = renderAi(<AiFeedback exerciseId={ID} text={TEXT} ready />, { send: d.send });
      fireEvent.click(button());
      await answer(d, { kind: "error", code });
      expect(screen.queryByRole("button")).toBeNull();
      expect(missingLangEn(container)).toEqual([]);
      unmount();
    }
  });

  it("the label is ONE flex item of the button, so the spaces around the lang=en span are kept", () => {
    const d = deferredSend();
    renderAi(<AiFeedback exerciseId={ID} text={TEXT} ready />, { send: d.send });
    // the button is display:flex: bare text nodes and the <span lang="en"> would each be a flex item and "ให้ AI ตรวจ"
    // was drawn as "ให้AIตรวจ" (seen in a browser, 2026-12-14)
    expect(button().children).toHaveLength(1);
    expect(button().firstElementChild).toHaveTextContent("ให้ AI ตรวจ");
  });

  it("when the focused button goes away with a final error, focus moves to the message, not to <body>", async () => {
    const d = deferredSend();
    renderAi(<AiFeedback exerciseId={ID} text={TEXT} ready />, { send: d.send });
    button().focus();
    fireEvent.click(button());
    await answer(d, { kind: "error", code: "ai_cap_reached" });
    expect(screen.queryByRole("button")).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId("ai-error"));
  });

  it("offline: says it needs the internet and sends nothing (never queued)", () => {
    const d = deferredSend();
    renderAi(<AiFeedback exerciseId={ID} text={TEXT} ready />, { send: d.send, online: () => false });
    fireEvent.click(button());
    expect(d.send).not.toHaveBeenCalled();
    expect(screen.getByTestId("ai-error")).toHaveTextContent(/^ต้องใช้อินเทอร์เน็ต/);
    expect(screen.getByRole("button", { name: "ลองใหม่" })).toBeEnabled();
  });

  it("a text over 1500 characters is not sent", () => {
    const d = deferredSend();
    renderAi(<AiFeedback exerciseId={ID} text={"a ".repeat(800)} ready />, { send: d.send });
    fireEvent.click(button());
    expect(d.send).not.toHaveBeenCalled();
    expect(screen.getByTestId("ai-error")).toHaveTextContent("1,500");
  });

  it("aborts the request when it unmounts, and a late answer changes nothing", async () => {
    const d = deferredSend();
    const err = vi.spyOn(console, "error");
    const { unmount } = renderAi(<AiFeedback exerciseId={ID} text={TEXT} ready />, { send: d.send });
    fireEvent.click(button());
    expect(d.calls[0].signal.aborted).toBe(false);
    unmount();
    expect(d.calls[0].signal.aborted).toBe(true);
    await answer(d, { kind: "ok", feedback: fixed });
    expect(err).not.toHaveBeenCalled();
    err.mockRestore();
  });
});
