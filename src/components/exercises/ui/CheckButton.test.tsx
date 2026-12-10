import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CheckButton, CheckLabelContext, CheckSlotContext } from "./CheckButton";
import { ExerciseShell } from "./ExerciseShell";

describe("CheckButton", () => {
  it("is a plain button by default and a submit button on request", () => {
    const { rerender } = render(<CheckButton disabled={false} />);
    expect(screen.getByRole("button", { name: "ตรวจคำตอบ" })).toHaveAttribute("type", "button");
    rerender(<CheckButton disabled={false} type="submit" />);
    expect(screen.getByRole("button", { name: "ตรวจคำตอบ" })).toHaveAttribute("type", "submit");
  });

  it("renders nothing once hidden (after a result)", () => {
    render(<CheckButton disabled={false} hidden />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("reads its label from CheckLabelContext, and defaults to ตรวจคำตอบ", () => {
    const { rerender } = render(<CheckButton disabled={false} />);
    expect(screen.getByRole("button")).toHaveTextContent("ตรวจคำตอบ");
    rerender(<CheckLabelContext.Provider value="ยืนยันคำตอบ"><CheckButton disabled={false} /></CheckLabelContext.Provider>);
    expect(screen.getByRole("button", { name: "ยืนยันคำตอบ" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "ตรวจคำตอบ" })).toBeNull();
  });

  it("the label applies to every exercise's own check button", async () => {
    const { renderExercise } = await import("../registry");
    const { weekOne } = await import("@/lib/answers/test-content");
    const { renderWithAudio } = await import("../test-helpers");
    const e = weekOne.flatMap((l) => l.sections.flatMap((s) => s.exercises)).find((x) => x.type === "translate_th_en")!;
    renderWithAudio(<CheckLabelContext.Provider value="ยืนยันคำตอบ">{renderExercise(e, { vocab: {}, onAnswer: () => {}, onContinue: () => {} })}</CheckLabelContext.Provider>);
    expect(screen.getByRole("button", { name: "ยืนยันคำตอบ" })).toBeInTheDocument();
  });

  it("outside a player (review, previews, single-exercise tests) it stays in place, inside its form", () => {
    const { container } = render(<ExerciseShell onSubmit={() => {}}><CheckButton type="submit" disabled={false} /></ExerciseShell>);
    expect(container.querySelector("form")).toContainElement(screen.getByRole("button", { name: "ตรวจคำตอบ" }));
  });

  it("in a player whose bar is not on the page yet (the server's HTML, before hydration) draws nothing: no button that jumps into the bar", () => {
    const { container } = render(
      <CheckSlotContext.Provider value={null}>
        <CheckButton disabled={false} />
      </CheckSlotContext.Provider>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("an inPlace button does not wait for the bar", () => {
    render(
      <CheckSlotContext.Provider value={null}>
        <CheckButton disabled={false} inPlace />
      </CheckSlotContext.Provider>,
    );
    expect(screen.getByRole("button", { name: "ตรวจคำตอบ" })).toBeInTheDocument();
  });

  it("every exercise whose answer is typed in a <textarea> keeps its check button in place (guard for new exercises)", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const dir = path.join(process.cwd(), "src/components/exercises");
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".tsx") && !f.includes(".test."));
    const multiLine = files.filter((f) => {
      const src = fs.readFileSync(path.join(dir, f), "utf8");
      return src.includes("<textarea") && src.includes("<CheckButton");
    });
    expect(multiLine.sort()).toEqual(["FreeWrite.tsx", "UseInSentence.tsx"]);
    for (const f of multiLine) {
      const uses = fs.readFileSync(path.join(dir, f), "utf8").match(/<CheckButton\b[\s\S]*?\/>/g) ?? [];
      expect(uses.length, f).toBeGreaterThan(0);
      for (const u of uses) {
        expect(u, f).toMatch(/\binPlace\b/);
        expect(u, f).not.toMatch(/inPlace=\{false\}/);
      }
    }
  });
});
