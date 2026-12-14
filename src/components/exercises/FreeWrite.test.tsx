import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FreeWrite } from "./FreeWrite";
import { AiContext } from "./ui/ai-context";
import { baseProps, exercise, renderWithAudio } from "./test-helpers";

const ex = exercise("d007-write-01", "free_write");
const box = () => screen.getByRole("textbox");
const check = () => screen.getByRole("button", { name: "ตรวจคำตอบ" });
const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

describe("FreeWrite", () => {
  it("shows the Thai instruction, the prompt and a 0 / minWords counter", () => {
    renderWithAudio(<FreeWrite {...baseProps()} exercise={ex} />);
    expect(screen.getByText(ex.instruction.th)).toBeInTheDocument();
    expect(screen.getByText(ex.prompt)).toBeInTheDocument();
    expect(screen.getByTestId("word-count")).toHaveTextContent(`0 / ${ex.minWords} คำ`);
    expect(box()).toHaveAttribute("lang", "en");
  });

  it("counts words live (ignoring punctuation-only tokens) and gates check on minWords", () => {
    renderWithAudio(<FreeWrite {...baseProps()} exercise={ex} />);
    fireEvent.change(box(), { target: { value: `${words(ex.minWords - 1)} - ,` } });
    expect(screen.getByTestId("word-count")).toHaveTextContent(`${ex.minWords - 1} / ${ex.minWords} คำ`);
    expect(check()).toBeDisabled();
    fireEvent.change(box(), { target: { value: words(ex.minWords) } });
    expect(check()).toBeEnabled();
  });

  it("answers once with the text and then shows a neutral saved note", () => {
    const props = baseProps();
    renderWithAudio(<FreeWrite {...props} exercise={ex} />);
    const text = words(ex.minWords);
    fireEvent.change(box(), { target: { value: text } });
    fireEvent.click(check());
    fireEvent.click(check());
    expect(props.onAnswer).toHaveBeenCalledTimes(1);
    expect(props.onAnswer).toHaveBeenCalledWith({ kind: "text", text });
    expect(screen.queryByText("บันทึกแล้ว")).toBeNull(); // the player shows the saved status
    expect(box()).toHaveAttribute("readonly");
    expect(box()).toHaveAttribute("aria-readonly", "true");
  });

  it("locks the box after a result and never styles it as right or wrong", () => {
    const props = baseProps();
    const { rerender } = renderWithAudio(<FreeWrite {...props} exercise={ex} />);
    fireEvent.change(box(), { target: { value: words(ex.minWords) } });
    fireEvent.click(check());
    rerender(<FreeWrite {...props} exercise={ex} result={{ correct: true, score: null }} />);
    expect(box()).toHaveAttribute("readonly");
    expect(screen.queryByRole("button", { name: "ตรวจคำตอบ" })).toBeNull();
    expect(box()).not.toHaveAttribute("data-state", "right");
    expect(box()).not.toHaveAttribute("data-state", "wrong");
    expect(screen.queryByText("บันทึกแล้ว")).toBeNull();
  });
});

describe("FreeWrite: ให้ AI ตรวจ (docs/plans/ai-plan.md D1, PR 6)", () => {
  const ai = { send: vi.fn(), online: () => true };
  it("without the server's flag the screen is unchanged: no button before or after the answer", () => {
    renderWithAudio(<FreeWrite {...baseProps()} exercise={ex} />);
    fireEvent.change(box(), { target: { value: words(ex.minWords) } });
    fireEvent.click(check());
    expect(screen.queryByRole("button", { name: "ให้ AI ตรวจ" })).toBeNull();
  });
  it("with the flag the button comes only after the learner's own answer is saved, and the answer is the same", () => {
    const props = baseProps();
    renderWithAudio(<AiContext.Provider value={{ writing: ai, conversation: null }}><FreeWrite {...props} exercise={ex} /></AiContext.Provider>);
    fireEvent.change(box(), { target: { value: words(ex.minWords) } });
    expect(screen.queryByRole("button", { name: "ให้ AI ตรวจ" })).toBeNull();
    fireEvent.click(check());
    expect(screen.getByRole("button", { name: "ให้ AI ตรวจ" })).toBeEnabled();
    expect(props.onAnswer).toHaveBeenCalledTimes(1);
    expect(props.onAnswer).toHaveBeenCalledWith({ kind: "text", text: words(ex.minWords) });
    expect(ai.send).not.toHaveBeenCalled();
  });
});
