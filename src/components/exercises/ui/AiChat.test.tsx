// "คุยต่อกับ AI" under a roleplay (docs/plans/ai-plan.md D2-D5, 2, 3.5, 3.6, 3.10, PR 8): practice only, never queued,
// one request at a time, only on an explicit tap or Enter, plain text, bounded by the contract.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatOutcome, SendConversationTurn } from "@/lib/conversation/client";
import { CONVERSATION_ERROR_CODES, conversationRequestSchema, type ConversationTurn } from "@/lib/conversation/contract";
import { missingLangEn, thaiUnderEn } from "../a11y-check";
import { AiChat } from "./AiChat";
import { AiContext, type AiConversation } from "./ai-context";
import { keepInView } from "./keep-in-view";

vi.mock("./keep-in-view", () => ({ keepInView: vi.fn() }));
// the client's own bound check is tested in client.test.ts (a forged or oversized transcript); here only that the chat obeys it
const forceOver = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/conversation/client", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/conversation/client")>();
  return { ...real, buildConversationRequest: (...a: Parameters<typeof real.buildConversationRequest>) => (forceOver.on ? { ok: false as const, code: "conversation_over" as const } : real.buildConversationRequest(...a)) };
});

const ID = "d173-speak-03";
const NOTE = "ฝึกคุยกับ AI เท่านั้น AI อาจผิดได้ ไม่นับคะแนน";
const CLOSING = "จบการคุยกับ AI แล้ว กด ถัดไป เพื่อทำข้อต่อไป";

const aiTurn = (over: Partial<ConversationTurn> = {}): ConversationTurn => ({
  ok: true, reply: "Nice to meet you. Where are you from?", replyTh: "ยินดีที่ได้รู้จัก คุณมาจากไหน", correction: null, tipsTh: [], done: false, turnsLeft: 7, ...over,
});

/** A sender whose answers the test releases by hand. */
function deferredSend() {
  const calls: { req: Parameters<SendConversationTurn>[0]; signal: AbortSignal; resolve(o: ChatOutcome): void }[] = [];
  const send = vi.fn<SendConversationTurn>((req, signal) => new Promise((resolve) => { calls.push({ req, signal, resolve }); }));
  return { send, calls };
}

function renderChat(ui: ReactElement, ai: Partial<AiConversation> & { send: SendConversationTurn }) {
  const value: AiConversation = { online: () => true, ...ai };
  const wrap = (el: ReactElement) => <AiContext.Provider value={{ writing: null, conversation: value }}>{el}</AiContext.Provider>;
  const out = render(wrap(ui));
  return { ...out, rerender: (el: ReactElement) => out.rerender(wrap(el)) };
}
const entry = () => screen.getByRole("button", { name: "คุยต่อกับ AI" });
const field = () => screen.getByRole("textbox", { name: "ข้อความถึง AI" }) as HTMLTextAreaElement;
const sendButton = () => screen.getByRole("button", { name: "ส่ง" });
const live = () => screen.getByTestId("ai-chat-live");
const type = (text: string) => fireEvent.change(field(), { target: { value: text } });

async function answer(d: ReturnType<typeof deferredSend>, outcome: ChatOutcome, i = d.calls.length - 1) {
  await act(async () => { d.calls[i].resolve(outcome); });
}
/** Opens the chat, types and taps ส่ง, and answers with `turn`. */
async function say(d: ReturnType<typeof deferredSend>, text: string, turn: ConversationTurn = aiTurn()) {
  type(text);
  fireEvent.click(sendButton());
  await answer(d, { kind: "ok", turn });
}
function openChat(d = deferredSend(), extra: Partial<AiConversation> = {}) {
  const r = renderChat(<AiChat exerciseId={ID} ready />, { send: d.send, ...extra });
  fireEvent.click(entry());
  return { d, ...r };
}

beforeEach(() => { vi.mocked(keepInView).mockClear(); forceOver.on = false; });

describe("AiChat: when it exists", () => {
  it("renders nothing without the server's flag (no provider, or the conversation off) or before the roleplay's answer is saved", () => {
    const off = render(<AiChat exerciseId={ID} ready />);
    expect(off.container.innerHTML).toBe("");
    const writingOnly = render(<AiContext.Provider value={{ writing: { send: vi.fn(), online: () => true }, conversation: null }}><AiChat exerciseId={ID} ready /></AiContext.Provider>);
    expect(writingOnly.container.innerHTML).toBe("");
    const d = deferredSend();
    const r = renderChat(<AiChat exerciseId={ID} ready={false} />, { send: d.send });
    expect(r.container.innerHTML).toBe("");
    r.rerender(<AiChat exerciseId={ID} ready />);
    expect(entry()).toBeEnabled();
    expect(d.send).not.toHaveBeenCalled();
  });

  it("entry: a secondary button and the fixed note (practice with AI, may be wrong, not scored); nothing is sent", () => {
    const d = deferredSend();
    renderChat(<AiChat exerciseId={ID} ready />, { send: d.send });
    expect(entry().className).toContain("border-line");
    expect(entry().className).not.toContain("bg-accent"); // the accent stays on ถัดไป
    expect(screen.getByText(/ฝึกคุยกับ/)).toHaveTextContent(NOTE);
    expect(d.send).not.toHaveBeenCalled();
  });

  it("the labels are ONE flex item of their buttons, so the spaces around the lang=en span are kept (the PR 6 trap)", () => {
    openChat();
    renderChat(<AiChat exerciseId={ID} ready />, { send: vi.fn() });
    // a flex button makes every bare text node and the <span lang="en"> its own flex item: "คุยต่อกับ AI" drawn as "คุยต่อกับAI"
    expect(entry().children).toHaveLength(1);
    expect(entry().firstElementChild).toHaveTextContent("คุยต่อกับ AI");
    expect(sendButton().children).toHaveLength(1);
  });

  it("the tap opens the chat and sends nothing: the learner types first; 8 turns left; focus in the field", () => {
    const { d } = openChat();
    expect(screen.queryByRole("button", { name: "คุยต่อกับ AI" })).toBeNull();
    expect(d.send).not.toHaveBeenCalled();
    expect(screen.getByText("เหลืออีก 8 รอบ")).toBeInTheDocument();
    expect(screen.getByText(/พิมพ์ประโยคแรก/)).toBeInTheDocument();
    expect(document.activeElement).toBe(field());
    expect(field()).toHaveAttribute("lang", "en");
    expect(screen.getByText(/ฝึกคุยกับ/)).toHaveTextContent(NOTE);
  });
});

describe("AiChat: the money rules", () => {
  it("nothing is sent without a tap on ส่ง or Enter: typing sends nothing; an empty or blank message cannot be sent", () => {
    const { d } = openChat();
    expect(sendButton()).toBeDisabled();
    type("   ");
    expect(sendButton()).toBeDisabled();
    fireEvent.keyDown(field(), { key: "Enter" });
    fireEvent.click(sendButton());
    type("Hello, I am Nok");
    expect(d.send).not.toHaveBeenCalled();
    expect(sendButton()).toBeEnabled();
  });

  it("one request at a time: a double tap, or Enter then a tap, sends once; the field is locked while it runs", async () => {
    const { d } = openChat();
    type("  Hi! I am Nok.  ");
    fireEvent.keyDown(field(), { key: "Enter" });
    fireEvent.click(sendButton());
    fireEvent.click(sendButton());
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(d.send).toHaveBeenCalledTimes(1);
    expect(d.calls[0].req).toEqual({ day: 173, exerciseId: ID, history: [], message: "Hi! I am Nok." });
    expect(sendButton()).toBeDisabled();
    expect(field()).toHaveAttribute("readonly");
    expect(screen.getByText(/กำลังพิมพ์…/)).toHaveTextContent("AI กำลังพิมพ์…");
    expect(live()).toHaveTextContent("AI กำลังพิมพ์");
  });

  it("Enter sends; Shift+Enter and an Enter that ends an IME composition (Thai keyboard) do not", () => {
    const { d } = openChat();
    type("Hello");
    fireEvent.keyDown(field(), { key: "Enter", shiftKey: true });
    fireEvent.keyDown(field(), { key: "Enter", isComposing: true });
    expect(d.send).not.toHaveBeenCalled();
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(d.send).toHaveBeenCalledTimes(1);
  });

  it("a draft over the limit is cut at the limit, and never inside an emoji", () => {
    openChat();
    type("a".repeat(299) + "😀"); // the emoji is two UTF-16 units: 301 in all
    expect(field()).toHaveValue("a".repeat(299));
    type("b".repeat(305));
    expect(field()).toHaveValue("b".repeat(300));
  });

  it("a held Enter (key auto-repeat) never sends: every send needs its own key press", () => {
    // after a retryable failure the draft stays in the field: a held Enter would otherwise re-send (and pay) on every repeat
    const { d } = openChat();
    type("Hello");
    fireEvent.keyDown(field(), { key: "Enter", repeat: true });
    fireEvent.keyDown(field(), { key: "Enter", repeat: true });
    expect(d.send).not.toHaveBeenCalled();
    expect(field()).toHaveValue("Hello"); // and no newline was added
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(d.send).toHaveBeenCalledTimes(1);
  });

  it("the history sent is exactly the local transcript: learner first, alternating, ending on ai, each request valid", async () => {
    const { d } = openChat();
    await say(d, "Hi! I am Nok.", aiTurn({ reply: "Hello Nok! Where are you from?", turnsLeft: 7 }));
    await say(d, " I am from Chiang Mai. ", aiTurn({ reply: "Lovely. Do you like it?", turnsLeft: 6 }));
    type("Yes, I like it.");
    fireEvent.click(sendButton());
    expect(d.calls[2].req).toEqual({
      day: 173, exerciseId: ID, message: "Yes, I like it.",
      history: [
        { role: "learner", text: "Hi! I am Nok." }, { role: "ai", text: "Hello Nok! Where are you from?" },
        { role: "learner", text: "I am from Chiang Mai." }, { role: "ai", text: "Lovely. Do you like it?" },
      ],
    });
    for (const c of d.calls) expect(conversationRequestSchema.safeParse(c.req).success).toBe(true);
  });

  it("no automatic retry: a failed turn keeps the message in the field and waits for a tap; the retry is one new call", async () => {
    vi.useFakeTimers();
    try {
      const { d } = openChat();
      type("Hi! I am Nok.");
      fireEvent.click(sendButton());
      await answer(d, { kind: "error", code: "ai_unavailable" });
      await act(async () => { vi.advanceTimersByTime(120_000); });
      expect(d.send).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("ai-chat-error")).toHaveTextContent("ติดต่อ AI ไม่ได้ ลองใหม่อีกครั้ง");
      expect(field().value).toBe("Hi! I am Nok.");
      expect(screen.queryByRole("listitem")).toBeNull(); // nothing joined the transcript
      fireEvent.click(sendButton());
      expect(d.send).toHaveBeenCalledTimes(2);
      expect(d.calls[1].req).toEqual(d.calls[0].req);
    } finally {
      vi.useRealTimers();
    }
  });

  it("after done no request is possible: the field and ส่ง go away, the tips and the closing line are shown (focused)", async () => {
    const { d } = openChat();
    field().focus();
    await say(d, "Thank you. Bye!", aiTurn({ reply: "Thank you for the chat. Goodbye!", replyTh: "ขอบคุณที่คุยกันนะ ลาก่อน", tipsTh: ["ใช้ please เวลาขอ", "ลองถามกลับบ้าง"], done: true, turnsLeft: 0 }));
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText(/เหลืออีก/)).toBeNull();
    const tips = screen.getByRole("list", { name: "ข้อแนะนำจาก AI" });
    expect(within(tips).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["ใช้ please เวลาขอ", "ลองถามกลับบ้าง"]);
    const end = screen.getByTestId("ai-chat-end");
    expect(end).toHaveTextContent(CLOSING);
    expect(document.activeElement).toBe(end);
    expect(within(screen.getByRole("list", { name: "คุยกับ AI" })).getByText("Thank you for the chat. Goodbye!")).toHaveAttribute("lang", "en");
    expect(d.send).toHaveBeenCalledTimes(1);
  });

  it("after conversation_over (409) the conversation ends gracefully and nothing more can be sent", async () => {
    const { d } = openChat();
    type("Hello again");
    fireEvent.click(sendButton());
    await answer(d, { kind: "error", code: "conversation_over" });
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByTestId("ai-chat-error")).toBeNull();
    expect(screen.getByTestId("ai-chat-end")).toHaveTextContent(CLOSING);
    expect(d.send).toHaveBeenCalledTimes(1);
  });

  it("8 learner turns at most: the counter goes down with the server's turnsLeft and the 8th reply ends it", async () => {
    const { d } = openChat();
    for (let i = 1; i <= 8; i++) {
      expect(screen.getByText(`เหลืออีก ${9 - i} รอบ`)).toBeInTheDocument();
      await say(d, `Message ${i}`, aiTurn({ reply: `Reply ${i}`, turnsLeft: 8 - i, done: i === 8 }));
    }
    expect(d.send).toHaveBeenCalledTimes(8);
    expect(d.calls[7].req.history).toHaveLength(14);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("a conversation at every bound (300-character messages, 200-character replies) stays within the contract: 8 valid requests", async () => {
    const { d } = openChat();
    for (let i = 1; i <= 8; i++) await say(d, "m".repeat(300), aiTurn({ reply: "r".repeat(200), turnsLeft: 8 - i, done: i === 8 }));
    expect(d.send).toHaveBeenCalledTimes(8);
    for (const c of d.calls) expect(conversationRequestSchema.safeParse(c.req).success).toBe(true);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("when the next request would pass the contract's bounds (conversation_over from the client) the chat ends instead of sending", async () => {
    const { d } = openChat();
    await say(d, "Hi!");
    forceOver.on = true;
    type("Hello again");
    fireEvent.click(sendButton());
    expect(d.send).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByTestId("ai-chat-end")).toHaveTextContent(CLOSING);
  });

  it("offline: says it needs the internet, sends nothing (never queued) and keeps the message", () => {
    const { d } = openChat(deferredSend(), { online: () => false });
    type("Hi!");
    fireEvent.click(sendButton());
    expect(d.send).not.toHaveBeenCalled();
    expect(screen.getByTestId("ai-chat-error")).toHaveTextContent(/^ต้องใช้อินเทอร์เน็ต/);
    expect(field().value).toBe("Hi!");
  });

  it("an error that trying again cannot fix ends the chat: no field, focus on the message (ai_billing, ai_not_configured ...)", async () => {
    for (const code of ["ai_billing", "ai_not_configured", "ai_cap_reached", "locked_day", "not_roleplay_exercise"] as const) {
      const { d, unmount, container } = openChat();
      type("Hi!");
      fireEvent.click(sendButton());
      await answer(d, { kind: "error", code });
      expect(screen.queryByRole("textbox")).toBeNull();
      expect(screen.queryByRole("button")).toBeNull();
      expect(document.activeElement).toBe(screen.getByTestId("ai-chat-error"));
      expect(missingLangEn(container)).toEqual([]);
      unmount();
    }
  });

  it.each(CONVERSATION_ERROR_CODES.filter((c) => c !== "conversation_over"))("error %s shows a Thai message (announced)", async (code) => {
    const { d } = openChat();
    type("Hi!");
    fireEvent.click(sendButton());
    await answer(d, { kind: "error", code });
    const msg = screen.getByTestId("ai-chat-error");
    expect(msg.textContent).toMatch(/[฀-๿]/);
    expect(live()).toHaveTextContent(msg.textContent!);
  });

  it("ai_busy with Retry-After says when to try again", async () => {
    const { d } = openChat();
    type("Hi!");
    fireEvent.click(sendButton());
    await answer(d, { kind: "error", code: "ai_busy", retryAfterSeconds: 300 });
    expect(screen.getByTestId("ai-chat-error")).toHaveTextContent("AI ไม่ว่างตอนนี้ ลองใหม่ได้ในอีก 5 นาที");
    expect(sendButton()).toBeEnabled();
  });

  it("aborts the running call when it unmounts (ถัดไป), and a late answer changes nothing", async () => {
    const err = vi.spyOn(console, "error");
    const { d, unmount } = openChat();
    type("Hi!");
    fireEvent.click(sendButton());
    expect(d.calls[0].signal.aborted).toBe(false);
    unmount();
    expect(d.calls[0].signal.aborted).toBe(true);
    await answer(d, { kind: "ok", turn: aiTurn() });
    expect(err).not.toHaveBeenCalled();
    err.mockRestore();
  });
});

describe("AiChat: the conversation on screen", () => {
  it("each reply: the English line (lang=en), its Thai gloss (smaller, muted), the learner's own line; field cleared, 7 left", async () => {
    const { d, container } = openChat();
    await say(d, "Hi! I am Nok.");
    const items = within(screen.getByRole("list", { name: "คุยกับ AI" })).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText("Hi! I am Nok.")).toHaveAttribute("lang", "en");
    expect(within(items[1]).getByText("Nice to meet you. Where are you from?")).toHaveAttribute("lang", "en");
    const gloss = within(items[1]).getByText("ยินดีที่ได้รู้จัก คุณมาจากไหน");
    expect(gloss.className).toContain("text-sm");
    expect(gloss.className).toContain("text-muted");
    expect(field().value).toBe("");
    expect(screen.getByText("เหลืออีก 7 รอบ")).toBeInTheDocument();
    expect(missingLangEn(container)).toEqual([]);
    expect(thaiUnderEn(container)).toEqual([]);
  });

  it("a correction is gentle advice on the learner's last line: original → fix and a Thai explanation, no right/wrong colours", async () => {
    const { d, container } = openChat();
    await say(d, "I am go to school.", aiTurn({ correction: { original: "I am go", fix: "I go", explainTh: "ใช้ go ตรงๆ ไม่ต้องมี am" } }));
    const advice = screen.getByTestId("ai-chat-correction");
    expect(advice).toHaveTextContent("I am go");
    expect(advice).toHaveTextContent("I go");
    expect(advice).toHaveTextContent("ใช้ go ตรงๆ ไม่ต้องมี am");
    expect(within(advice).getByText("I am go")).toHaveAttribute("lang", "en");
    expect(within(advice).getByText("I go")).toHaveAttribute("lang", "en");
    expect(container.innerHTML).not.toMatch(/\b(text|bg|border)-(good|bad)/);
    expect(container.textContent).not.toMatch(/[✓✗]/);
    expect(missingLangEn(container)).toEqual([]);
    expect(thaiUnderEn(container)).toEqual([]);
  });

  it("every string from the model is plain text: markup is shown, never parsed", async () => {
    const evil = '<img src=x onerror="window.__pwned=1">';
    const { d, container } = openChat();
    await say(d, "Hi", aiTurn({
      reply: evil, replyTh: `แปล ${evil}`, correction: { original: evil, fix: `${evil}!`, explainTh: `อธิบาย ${evil}` }, tipsTh: [`เคล็ดลับ ${evil}`], done: true, turnsLeft: 0,
    }));
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("[onerror]")).toBeNull();
    expect(container.textContent).toContain(evil);
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
  });

  it("long words wrap instead of widening the screen", async () => {
    const { d } = openChat();
    await say(d, "a".repeat(120), aiTurn({ reply: "b".repeat(150) }));
    expect(screen.getByRole("list", { name: "คุยกับ AI" }).className).toMatch(/break-words|\[overflow-wrap:anywhere\]/);
  });

  it("a new message is scrolled into view without taking focus from the field; focus is back in the field after a reply", async () => {
    const { d } = openChat();
    field().focus();
    await say(d, "Hi!");
    expect(vi.mocked(keepInView)).toHaveBeenCalled();
    expect(document.activeElement).toBe(field());
  });

  it("the reply is announced in the sr-only live region, the English part inside lang=en", async () => {
    const { d } = openChat();
    await say(d, "Hi!");
    expect(live()).toHaveAttribute("aria-live", "polite");
    expect(live().className).toContain("sr-only");
    expect(live()).toHaveTextContent("Nice to meet you. Where are you from?");
    expect(within(live()).getByText("Nice to meet you. Where are you from?")).toHaveAttribute("lang", "en");
  });

  it("focus is not pulled into the chat when the learner moved it elsewhere during the call", async () => {
    render(<input aria-label="other" />);
    const { d } = openChat();
    type("Hi!");
    fireEvent.click(sendButton());
    const other = screen.getByRole("textbox", { name: "other" });
    other.focus();
    await answer(d, { kind: "ok", turn: aiTurn() });
    expect(document.activeElement).toBe(other);
  });

  it("at most 300 characters: longer input is cut; a quiet counter shows near the limit only", () => {
    openChat();
    type("a".repeat(200));
    expect(screen.queryByTestId("ai-chat-count")).toBeNull();
    type("a".repeat(350));
    expect(field().value).toHaveLength(300);
    expect(screen.getByTestId("ai-chat-count")).toHaveTextContent("300/300");
    expect(field()).toHaveAttribute("maxlength", "300");
  });
});
