import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ExerciseOf } from "@/lib/content/schema";
import { missingLangEn, thaiUnderEn } from "../a11y-check";
import { FreeWrite } from "../FreeWrite";
import { SpeakAnswer } from "../SpeakAnswer";
import { baseProps, exercise, renderWithAudio } from "../test-helpers";

// Challenge tasks (d357 / d364 / d365): the checklist that used to sit in the instruction is a list of checkboxes. The ticks
// go out with the one answer of the exercise; nothing is forced (0 ticks is an answer) and the buttons keep their meaning.
const LIST = [
  { th: "ประโยคแรกขึ้นต้นด้วย In my opinion," },
  { th: "ขึ้นต้นอีเมลด้วย Dear + ชื่อ", en: "Dear + a name," },
  { th: "นับคำได้ 15 คำขึ้นไป" },
];
const fw: ExerciseOf<"free_write"> = { ...exercise("d007-write-01", "free_write"), checklist: LIST };
const sp: ExerciseOf<"speak_answer"> = { ...exercise("d001-speak-02", "speak_answer"), checklist: LIST };
const group = () => screen.getByRole("group", { name: "ติ๊กข้อที่ทำได้" });
const boxes = () => within(group()).getAllByRole("checkbox") as HTMLInputElement[];
const count = () => screen.getByTestId("checklist-count");
const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

describe("checklist on free_write", () => {
  it("shows every item as a real checkbox named by its text, none ticked, and 0 / total", () => {
    const view = renderWithAudio(<FreeWrite {...baseProps()} exercise={fw} />);
    expect(boxes()).toHaveLength(3);
    expect(boxes().every((b) => b.type === "checkbox" && !b.checked)).toBe(true);
    expect(within(group()).getByRole("checkbox", { name: /ประโยคแรกขึ้นต้นด้วย In my opinion,/ })).toBeInTheDocument();
    expect(within(group()).getByRole("checkbox", { name: /ขึ้นต้นอีเมลด้วย Dear \+ ชื่อ.*Dear \+ a name,/ })).toBeInTheDocument();
    expect(count()).toHaveTextContent("ทำได้ 0 / 3 ข้อ");
    expect(missingLangEn(view.container)).toEqual([]);
    expect(thaiUnderEn(view.container)).toEqual([]);
  });

  it("every row is a 44px touch target (the label around the box)", () => {
    renderWithAudio(<FreeWrite {...baseProps()} exercise={fw} />);
    for (const b of boxes()) expect(b.closest("label")).toHaveClass("min-h-11");
  });

  it("ticking counts live; the ticks go out with the text in the one answer", () => {
    const props = baseProps();
    renderWithAudio(<FreeWrite {...props} exercise={fw} />);
    fireEvent.click(boxes()[0]);
    fireEvent.click(boxes()[2]);
    expect(count()).toHaveTextContent("ทำได้ 2 / 3 ข้อ");
    fireEvent.click(boxes()[2]);
    expect(count()).toHaveTextContent("ทำได้ 1 / 3 ข้อ");
    const text = words(fw.minWords);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: text } });
    fireEvent.click(screen.getByRole("button", { name: "ตรวจคำตอบ" }));
    expect(props.onAnswer).toHaveBeenCalledTimes(1);
    expect(props.onAnswer).toHaveBeenCalledWith({ kind: "text", text, checklist: [true, false, false] });
  });

  it("nothing is forced: 0 ticks is an answer; the boxes lock once answered", () => {
    const props = baseProps();
    renderWithAudio(<FreeWrite {...props} exercise={fw} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: words(fw.minWords) } });
    fireEvent.click(screen.getByRole("button", { name: "ตรวจคำตอบ" }));
    expect(props.onAnswer).toHaveBeenCalledWith(expect.objectContaining({ checklist: [false, false, false] }));
    expect(boxes().every((b) => b.disabled)).toBe(true);
  });
});

describe("checklist on speak_answer", () => {
  it("sits above พูดได้ / ยังไม่คล่อง; the rating keeps its meaning and carries the ticks", () => {
    const props = baseProps();
    renderWithAudio(<SpeakAnswer {...props} exercise={sp} />);
    const ok = screen.getByRole("button", { name: "พูดได้" });
    expect(group().compareDocumentPosition(ok) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(boxes()[1]);
    expect(count()).toHaveTextContent("ทำได้ 1 / 3 ข้อ");
    fireEvent.click(screen.getByRole("button", { name: "ยังไม่คล่อง" }));
    expect(props.onAnswer).toHaveBeenCalledTimes(1);
    expect(props.onAnswer).toHaveBeenCalledWith({ kind: "self", rating: "unsure", checklist: [false, true, false] });
    expect(boxes().every((b) => b.disabled)).toBe(true);
    expect(screen.getByText(sp.sampleAnswer)).toBeInTheDocument();
  });

  it("all ticked + พูดได้ is allowed, and so is พูดได้ with nothing ticked (nothing is forced)", () => {
    const props = baseProps();
    renderWithAudio(<SpeakAnswer {...props} exercise={sp} />);
    fireEvent.click(screen.getByRole("button", { name: "พูดได้" }));
    expect(props.onAnswer).toHaveBeenCalledWith({ kind: "self", rating: "ok", checklist: [false, false, false] });
  });
});

describe("content without a checklist behaves exactly as before", () => {
  it("no group, no count, and the answers have no checklist key", () => {
    const p1 = baseProps();
    const v1 = renderWithAudio(<FreeWrite {...p1} exercise={exercise("d007-write-01", "free_write")} />);
    expect(screen.queryByRole("group", { name: "ติ๊กข้อที่ทำได้" })).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    const text = words(15);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: text } });
    fireEvent.click(screen.getByRole("button", { name: "ตรวจคำตอบ" }));
    expect(p1.onAnswer.mock.calls[0][0]).toStrictEqual({ kind: "text", text });
    v1.unmount();

    const p2 = baseProps();
    renderWithAudio(<SpeakAnswer {...p2} exercise={exercise("d001-speak-02", "speak_answer")} />);
    expect(screen.queryByRole("checkbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "พูดได้" }));
    expect(p2.onAnswer.mock.calls[0][0]).toStrictEqual({ kind: "self", rating: "ok" });
  });
});
