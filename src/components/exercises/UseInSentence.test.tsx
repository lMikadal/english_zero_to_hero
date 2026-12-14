import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { missingLangEn, thaiUnderEn } from "@/components/exercises/a11y-check";
import { fakeAudio, renderWithAudio } from "@/components/exercises/test-helpers";
import { smallTargets } from "@/components/exercises/touch-target-check";
import { UseInSentence } from "./UseInSentence";
import { AiContext } from "./ui/ai-context";

const exercise = { id: "d172-write-06", type: "use_in_sentence" as const, instruction: { th: "แต่งประโยคด้วยคำที่กำหนด" }, vocabId: "v-visit", prompt: "เล่าว่าคุณเคยไปเยี่ยมใคร (ใช้ have visited)" };
const vocab = {
  "v-visit": {
    word: "visit", th: "เยี่ยม, ไปเที่ยว", ipa: { us: "/x/", uk: "/x/" }, spellings: ["visit"], pos: "verb", forms: { past: "visited", pastParticiple: "visited" },
    examples: [{ en: "I visit my grandmother every Sunday.", th: "ฉันไปเยี่ยมคุณยายทุกวันอาทิตย์" }, { en: "We visited Chiang Mai last year.", th: "เราไปเที่ยวเชียงใหม่ปีที่แล้ว" }, { en: "Third example.", th: "ตัวอย่างที่สาม" }],
  },
};
const props = (over: object = {}) => ({ exercise, vocab, onAnswer: vi.fn(), onContinue: vi.fn(), ...over });
const box = () => screen.getByRole("textbox", { name: "เขียนประโยคของคุณ" });
const check = () => screen.getByRole("button", { name: "ตรวจคำตอบ" });
const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const met = () => within(screen.getByRole("list", { name: "สิ่งที่ประโยคต้องมี" })).getAllByRole("listitem").map((li) => li.getAttribute("data-met"));

describe("UseInSentence", () => {
  it("shows the word with its meaning and the prompt; no model sentence and no rating yet", () => {
    renderWithAudio(<UseInSentence {...props()} />, fakeAudio(true));
    expect(screen.getByText("visit")).toBeInTheDocument();
    expect(screen.getByText("เยี่ยม, ไปเที่ยว")).toBeInTheDocument();
    expect(screen.getByTestId("sentence-prompt")).toHaveTextContent("เล่าว่าคุณเคยไปเยี่ยมใคร (ใช้ have visited)");
    expect(screen.queryByText("ตัวอย่างประโยค")).toBeNull();
    expect(screen.queryByRole("button", { name: "เขียนได้" })).toBeNull();
  });

  it("the box stores the learner's own writing: no autocorrect, no spellcheck, no automatic capitals, and no more than 500 characters", () => {
    renderWithAudio(<UseInSentence {...props()} />, fakeAudio(true));
    expect(box()).toHaveAttribute("autocorrect", "off");
    expect(box()).toHaveAttribute("autocapitalize", "none");
    expect(box()).toHaveAttribute("autocomplete", "off");
    expect(box()).toHaveAttribute("spellcheck", "false");
    expect(box()).toHaveAttribute("maxlength", "500");
    expect(box()).toHaveAttribute("lang", "en");
  });

  it("the check button opens only when the sentence holds a form of the word and has three words; the two requirements say where it stands", async () => {
    renderWithAudio(<UseInSentence {...props()} />, fakeAudio(true));
    expect(check()).toBeDisabled();
    expect(met()).toEqual(["false", "false"]);
    await userEvent.type(box(), "I like tea");
    expect(check()).toBeDisabled();
    expect(met()).toEqual(["false", "true"]);
    await userEvent.clear(box());
    await userEvent.type(box(), "I visited");
    expect(met()).toEqual(["true", "false"]);
    await userEvent.type(box(), " Phuket.");
    expect(met()).toEqual(["true", "true"]);
    expect(check()).toBeEnabled();
  });

  it("after the check: the sentence is locked, up to two model sentences appear ABOVE the two rating buttons, and nothing has been sent yet", async () => {
    const p = props();
    renderWithAudio(<UseInSentence {...p} />, fakeAudio(true));
    await userEvent.type(box(), "I visited Phuket.");
    await userEvent.click(check());
    expect(box()).toHaveAttribute("readonly");
    expect(screen.queryByRole("button", { name: "ตรวจคำตอบ" })).toBeNull();
    expect(screen.queryByRole("list", { name: "สิ่งที่ประโยคต้องมี" })).toBeNull();
    const samples = within(screen.getByRole("list", { name: "ตัวอย่างประโยค" })).getAllByRole("listitem");
    expect(samples).toHaveLength(2);
    expect(samples[0]).toHaveTextContent("I visit my grandmother every Sunday.");
    expect(samples[0]).toHaveTextContent("ฉันไปเยี่ยมคุณยายทุกวันอาทิตย์");
    const ok = screen.getByRole("button", { name: "เขียนได้" });
    expect(screen.getByRole("button", { name: "ยังไม่มั่นใจ" })).toBeInTheDocument();
    expect(before(samples[1], ok)).toBe(true);
    expect(p.onAnswer).not.toHaveBeenCalled();
  });

  // Review of PR #92 (S5): "ตรวจคำตอบ" unmounts itself, so focus fell to <body> and a screen reader said nothing about the
  // model sentences and the two rating buttons that had just appeared.
  it("after the check, focus moves to the model sentences (a named group described by the rating hint), without a focus ring and without scrolling", async () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    try {
      renderWithAudio(<UseInSentence {...props()} />, fakeAudio(true));
      await userEvent.type(box(), "I visited Phuket.");
      expect(screen.queryByRole("group", { name: "ตัวอย่างประโยค" })).toBeNull();
      focus.mockClear();
      await userEvent.click(check());
      const group = screen.getByRole("group", { name: "ตัวอย่างประโยค" });
      expect(document.activeElement).toBe(group);
      expect(document.activeElement).not.toBe(document.body);
      expect(group).toHaveAttribute("tabindex", "-1"); // reachable by script only: not a new tab stop
      expect(group).toHaveAccessibleDescription("เทียบกับตัวอย่าง แล้วประเมินประโยคของตัวเอง");
      expect(within(group).getByRole("list", { name: "ตัวอย่างประโยค" })).toBeInTheDocument();
      expect(group.className).toContain("outline-none"); // no visual change: the global :focus-visible ring is not drawn on the card
      expect(focus.mock.contexts.at(-1)).toBe(group);
      expect(focus.mock.calls.at(-1)).toEqual([{ preventScroll: true }]); // the scroll is keepInView's job (the rating row)
      // the next stop for the keyboard and the screen reader is the first rating button
      await userEvent.tab();
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "เขียนได้" }));
    } finally {
      focus.mockRestore();
    }
  });

  it("focus is moved once, by the check: rating does not pull it back to the model sentences", async () => {
    renderWithAudio(<UseInSentence {...props()} />, fakeAudio(true));
    await userEvent.type(box(), "I visited Phuket.");
    await userEvent.click(check());
    const unsure = screen.getByRole("button", { name: "ยังไม่มั่นใจ" });
    unsure.focus();
    await userEvent.keyboard("{Enter}");
    expect(unsure).toHaveAttribute("aria-pressed", "true");
    expect(document.activeElement).not.toBe(screen.getByRole("group", { name: "ตัวอย่างประโยค" }));
  });

  it("the rating is the answer: one attempt that carries the rating AND the typed sentence (so it can be graded again later)", async () => {
    const p = props();
    renderWithAudio(<UseInSentence {...p} />, fakeAudio(true));
    await userEvent.type(box(), "  I visited Phuket. ");
    await userEvent.click(check());
    await userEvent.click(screen.getByRole("button", { name: "ยังไม่มั่นใจ" }));
    await userEvent.click(screen.getByRole("button", { name: "เขียนได้" })).catch(() => {});
    expect(p.onAnswer).toHaveBeenCalledTimes(1);
    expect(p.onAnswer).toHaveBeenCalledWith({ kind: "self", rating: "unsure", text: "I visited Phuket." });
    expect(screen.getByRole("button", { name: "ยังไม่มั่นใจ" })).toHaveAttribute("aria-pressed", "true");
  });

  it("the lesson's own samples win over the bank's examples", async () => {
    const own = { ...exercise, samples: [{ en: "I have visited Japan.", th: "ฉันเคยไปญี่ปุ่น" }] };
    renderWithAudio(<UseInSentence {...props({ exercise: own })} />, fakeAudio(true));
    await userEvent.type(box(), "I visited Phuket.");
    await userEvent.click(check());
    const samples = within(screen.getByRole("list", { name: "ตัวอย่างประโยค" })).getAllByRole("listitem");
    expect(samples.map((s) => s.textContent)).toEqual(["I have visited Japan.ฉันเคยไปญี่ปุ่น"]);
  });

  it("what the learner typed is shown as text, never as markup", async () => {
    renderWithAudio(<UseInSentence {...props()} />, fakeAudio(true));
    await userEvent.type(box(), "I visit <img src=x onerror=alert(1)> often");
    await userEvent.click(check());
    expect(document.querySelector("img")).toBeNull();
    expect(box()).toHaveValue("I visit <img src=x onerror=alert(1)> often");
  });

  it("with a result (the player has stored it) everything stays locked", async () => {
    const p = props();
    const view = renderWithAudio(<UseInSentence {...p} />, fakeAudio(true));
    await userEvent.type(box(), "I visited Phuket.");
    await userEvent.click(check());
    await userEvent.click(screen.getByRole("button", { name: "เขียนได้" }));
    view.rerender(<UseInSentence {...p} result={{ correct: true, score: null }} />);
    expect(screen.getByRole("button", { name: "เขียนได้" })).toBeDisabled();
    expect(box()).toHaveAttribute("readonly");
  });

  it("a word that is not in the lookup: the step can be skipped, nothing is sent", async () => {
    const p = props({ vocab: {} });
    renderWithAudio(<UseInSentence {...p} />, fakeAudio(true));
    expect(screen.queryByRole("textbox")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "ข้าม" }));
    expect(p.onContinue).toHaveBeenCalledTimes(1);
    expect(p.onAnswer).not.toHaveBeenCalled();
  });

  it("no English voice: the word is still shown, only the play buttons go; language marks and touch targets are right", async () => {
    const view = renderWithAudio(<UseInSentence {...props()} />, fakeAudio(false));
    await userEvent.type(box(), "I visited Phuket.");
    await userEvent.click(check());
    expect(screen.getByText("visit")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /ฟัง/ })).toBeNull();
    expect(missingLangEn(view.container)).toEqual([]);
    expect(thaiUnderEn(view.container)).toEqual([]);
    expect(smallTargets(view.container).filter((t) => !t.startsWith("<textarea"))).toEqual([]);
  });

  // 360px with the keyboard up leaves about 440px: the word card, the prompt, the box, the two requirements and the button
  // do not all fit, so when the box takes focus the page moves until the check button is above the keyboard and the action bar.
  it("focusing the box scrolls the check button into the visible area when it is below it, and leaves the page alone when it is not", async () => {
    const scrollBy = vi.fn();
    vi.stubGlobal("scrollBy", scrollBy);
    Object.defineProperty(window, "innerHeight", { value: 440, configurable: true });
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect");
    try {
      renderWithAudio(<UseInSentence {...props()} />, fakeAudio(true));
      rect.mockReturnValue({ bottom: 550, top: 502, left: 0, right: 0, width: 0, height: 48, x: 0, y: 502, toJSON: () => ({}) });
      await userEvent.click(box());
      expect(scrollBy).toHaveBeenCalledTimes(1);
      const [arg] = scrollBy.mock.calls[0] as [{ top: number }];
      expect(arg.top).toBeGreaterThanOrEqual(550 - 440);
      expect(arg.top).toBeLessThanOrEqual(550 - 440 + 64);
      scrollBy.mockClear();
      rect.mockReturnValue({ bottom: 300, top: 252, left: 0, right: 0, width: 0, height: 48, x: 0, y: 252, toJSON: () => ({}) });
      box().blur();
      await userEvent.click(box());
      expect(scrollBy).not.toHaveBeenCalled();
    } finally {
      rect.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  // Two model sentences of two lines each make the screen taller than a 360 x 740 phone: after "ตรวจคำตอบ" the rating
  // buttons landed under the sticky action bar (seen on the stage stack). The page moves just enough to show them.
  it("after the check, the rating buttons are scrolled into the visible area when they are below it, and the page is left alone when they are not", async () => {
    const scrollBy = vi.fn();
    vi.stubGlobal("scrollBy", scrollBy);
    Object.defineProperty(window, "innerHeight", { value: 740, configurable: true });
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect");
    try {
      rect.mockReturnValue({ bottom: 746, top: 697, left: 0, right: 0, width: 0, height: 49, x: 0, y: 697, toJSON: () => ({}) });
      const first = renderWithAudio(<UseInSentence {...props()} />, fakeAudio(true));
      await userEvent.type(box(), "I visited Phuket.");
      scrollBy.mockClear();
      await userEvent.click(check());
      expect(scrollBy).toHaveBeenCalledTimes(1);
      const [arg] = scrollBy.mock.calls[0] as [{ top: number }];
      expect(arg.top).toBeGreaterThanOrEqual(746 - 740);
      expect(arg.top).toBeLessThanOrEqual(746 - 740 + 64);
      first.unmount();
      rect.mockReturnValue({ bottom: 600, top: 551, left: 0, right: 0, width: 0, height: 49, x: 0, y: 551, toJSON: () => ({}) });
      renderWithAudio(<UseInSentence {...props()} />, fakeAudio(true));
      await userEvent.type(box(), "I visited Phuket.");
      scrollBy.mockClear();
      await userEvent.click(check());
      expect(scrollBy).not.toHaveBeenCalled();
    } finally {
      rect.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});

describe("UseInSentence: ให้ AI ตรวจ (docs/plans/ai-plan.md D1, PR 6)", () => {
  it("without the server's flag: no button at any step", async () => {
    renderWithAudio(<UseInSentence {...props()} />, fakeAudio(true));
    await userEvent.type(box(), "I have visited my aunt.");
    await userEvent.click(check());
    await userEvent.click(screen.getByRole("button", { name: "เขียนได้" }));
    expect(screen.queryByRole("button", { name: "ให้ AI ตรวจ" })).toBeNull();
  });
  it("with the flag: only after the self-rating (the learner judges against the models first); the answer is the same", async () => {
    const p = props();
    const ai = { send: vi.fn(), online: () => true };
    renderWithAudio(<AiContext.Provider value={{ writing: ai, conversation: null }}><UseInSentence {...p} /></AiContext.Provider>, fakeAudio(true));
    await userEvent.type(box(), "I have visited my aunt.");
    await userEvent.click(check());
    expect(screen.queryByRole("button", { name: "ให้ AI ตรวจ" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "เขียนได้" }));
    expect(screen.getByRole("button", { name: "ให้ AI ตรวจ" })).toBeEnabled();
    expect(p.onAnswer).toHaveBeenCalledTimes(1);
    expect(p.onAnswer).toHaveBeenCalledWith({ kind: "self", rating: "ok", text: "I have visited my aunt." });
    expect(ai.send).not.toHaveBeenCalled();
  });
});
