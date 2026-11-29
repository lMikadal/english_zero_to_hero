import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { missingLangEn, thaiUnderEn } from "@/components/exercises/a11y-check";
import { fakeAudio, renderWithAudio } from "@/components/exercises/test-helpers";
import { smallTargets } from "@/components/exercises/touch-target-check";
import { SpellWord } from "./SpellWord";

const exercise = { id: "d161-vocab-01", type: "spell_word" as const, instruction: { th: "ฟังแล้วสะกดคำ" }, vocabId: "v-friend" };
const vocab = { "v-friend": { word: "friend", th: "เพื่อน", ipa: { us: "/frend/", uk: "/frend/" }, spellings: ["friend"] } };
const props = () => ({ exercise, vocab, onAnswer: vi.fn(), onContinue: vi.fn() });
const box = () => screen.getByRole("textbox", { name: "พิมพ์คำที่ได้ยิน" });

describe("SpellWord", () => {
  it("with sound: the play buttons, the Thai meaning, an empty box; the word itself is nowhere on screen", async () => {
    const audio = fakeAudio(true);
    const { container } = renderWithAudio(<SpellWord {...props()} />, audio);
    await userEvent.click(await screen.findByRole("button", { name: "ฟัง" }));
    expect(audio.played).toEqual(["friend"]);
    expect(screen.getByRole("button", { name: "ฟังช้า 0.75×" })).toBeInTheDocument();
    expect(screen.getByText("เพื่อน")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/friend/i);
    expect(container.innerHTML).not.toMatch(/friend/i); // not in an attribute either
    expect(screen.queryByTestId("spelling-hint")).toBeNull();
  });

  it("the check button is off until something is typed; the answer goes out once, trimmed, as a text answer", async () => {
    const p = props();
    renderWithAudio(<SpellWord {...p} />, fakeAudio(true));
    const check = screen.getByRole("button", { name: "ตรวจคำตอบ" });
    expect(check).toBeDisabled();
    await userEvent.type(box(), " Freind ");
    await userEvent.click(check);
    await userEvent.click(check).catch(() => {});
    expect(p.onAnswer).toHaveBeenCalledTimes(1);
    expect(p.onAnswer).toHaveBeenCalledWith({ kind: "text", text: "Freind" });
  });

  it("no English voice: no skip; the meaning plus a hint (first letter, number of letters) and the item is still answered", async () => {
    const p = props();
    renderWithAudio(<SpellWord {...p} />, fakeAudio(false));
    const hint = await screen.findByTestId("spelling-hint");
    expect(hint).toHaveTextContent("f _ _ _ _ _");
    expect(hint).toHaveTextContent("6 ตัวอักษร");
    expect(hint.textContent).not.toMatch(/riend/); // one letter only: the hint does not give the word away
    expect(screen.getByText("อุปกรณ์นี้ไม่มีเสียงภาษาอังกฤษ")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "ข้าม" })).toBeNull();
    expect(screen.queryByRole("button", { name: /ฟัง/ })).toBeNull();
    await userEvent.type(box(), "friend");
    await userEvent.click(screen.getByRole("button", { name: "ตรวจคำตอบ" }));
    expect(p.onAnswer).toHaveBeenCalledWith({ kind: "text", text: "friend" });
    expect(p.onContinue).not.toHaveBeenCalled();
  });

  it("right: the box is marked right with a glyph and words (not colour alone), locked, no check button, no diff", async () => {
    const view = renderWithAudio(<SpellWord {...props()} />, fakeAudio(true));
    await userEvent.type(box(), "friend");
    await userEvent.click(screen.getByRole("button", { name: "ตรวจคำตอบ" }));
    view.rerender(<SpellWord {...props()} result={{ correct: true, score: 1 }} />);
    expect(box()).toHaveAttribute("data-state", "right");
    expect(box()).toBeDisabled();
    expect(screen.getByText("ถูก")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "ตรวจคำตอบ" })).toBeNull();
    expect(screen.queryByTestId("spelling-diff")).toBeNull();
  });

  it("wrong: the right spelling with the letters to fix marked by <mark> (underlined), the typed word, and a sentence that says where", async () => {
    const view = renderWithAudio(<SpellWord {...props()} />, fakeAudio(true));
    await userEvent.type(box(), "frend");
    await userEvent.click(screen.getByRole("button", { name: "ตรวจคำตอบ" }));
    view.rerender(<SpellWord {...props()} result={{ correct: false, score: 0 }} />);
    expect(box()).toHaveAttribute("data-state", "wrong");
    expect(box()).toHaveAttribute("aria-invalid", "true");
    const diff = screen.getByTestId("spelling-diff");
    expect(diff).toHaveTextContent("คำที่ถูก");
    expect(diff).toHaveTextContent("friend");
    expect(Array.from(diff.querySelectorAll("mark")).map((m) => m.textContent)).toEqual(["i"]);
    expect(diff.querySelector("mark")!.className).toMatch(/underline/);
    expect(diff).toHaveTextContent("ที่พิมพ์");
    expect(diff).toHaveTextContent("frend");
    expect(diff).toHaveTextContent("ดูตัวอักษรที่ 3");
  });

  it("a word with two spellings: the diff compares with the one closest to what was typed", async () => {
    const two = { "v-friend": { ...vocab["v-friend"], word: "colour", spellings: ["colour", "color"] } };
    const view = renderWithAudio(<SpellWord {...props()} vocab={two} />, fakeAudio(true));
    await userEvent.type(box(), "colr");
    await userEvent.click(screen.getByRole("button", { name: "ตรวจคำตอบ" }));
    view.rerender(<SpellWord {...props()} vocab={two} result={{ correct: false, score: 0 }} />);
    expect(screen.getByTestId("spelling-diff")).toHaveTextContent("color");
    expect(screen.getByTestId("spelling-diff")).not.toHaveTextContent("colour");
  });

  it("concealment (reveal=false): locked, but nothing says right or wrong and no spelling is shown", async () => {
    const view = renderWithAudio(<SpellWord {...props()} />, fakeAudio(true));
    await userEvent.type(box(), "frend");
    await userEvent.click(screen.getByRole("button", { name: "ตรวจคำตอบ" }));
    view.rerender(<SpellWord {...props()} result={{ correct: false, score: 0 }} reveal={false} />);
    expect(box()).toBeDisabled();
    expect(box()).toHaveAttribute("data-state", "idle");
    expect(screen.queryByTestId("spelling-diff")).toBeNull();
    expect(screen.queryByText(/ถูก|ผิด/)).toBeNull();
  });

  it("a word that is not in the lookup (content the validator would refuse): the learner is not stranded, the step can be skipped", async () => {
    const p = props();
    renderWithAudio(<SpellWord {...p} vocab={{}} />, fakeAudio(true));
    expect(screen.queryByRole("textbox")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "ข้าม" }));
    expect(p.onContinue).toHaveBeenCalledTimes(1);
    expect(p.onAnswer).not.toHaveBeenCalled();
  });

  it("language marks and touch targets", async () => {
    const view = renderWithAudio(<SpellWord {...props()} />, fakeAudio(false));
    await screen.findByTestId("spelling-hint");
    await userEvent.type(box(), "frend");
    view.rerender(<SpellWord {...props()} result={{ correct: false, score: 0 }} />);
    expect(missingLangEn(view.container)).toEqual([]);
    expect(thaiUnderEn(view.container)).toEqual([]);
    expect(smallTargets(view.container)).toEqual([]);
  });
});
