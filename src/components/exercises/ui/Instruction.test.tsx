import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Instruction } from "./Instruction";

describe("Instruction", () => {
  it("shows the Thai text as a heading and the English line marked lang=en", () => {
    render(<Instruction th="ฟังแล้วเลือก" en="Listen and choose" />);
    expect(screen.getByRole("heading", { level: 3, name: "ฟังแล้วเลือก" })).toBeInTheDocument();
    expect(screen.getByText("Listen and choose")).toHaveAttribute("lang", "en");
  });

  it("omits the English line when there is none", () => {
    const { container } = render(<Instruction th="ฟังแล้วเลือก" />);
    expect(container.querySelector("[lang=en]")).toBeNull();
  });

  it("an instruction without a line break renders exactly as before (one bold heading, MixedText for English runs)", () => {
    const { container } = render(<Instruction th="ฟังแล้วเลือก (เช่น sit กับ seat)" en="Listen and choose" />);
    expect(container.innerHTML).toMatchInlineSnapshot(`"<header><h3 class="text-[17px] font-bold leading-snug text-fg">ฟังแล้วเลือก (เช่น <span lang="en">sit</span> กับ <span lang="en">seat</span>)</h3><p lang="en" class="mt-0.5 text-[13px] text-muted">Listen and choose</p></header>"`);
  });

  describe("an instruction with line breaks", () => {
    const TH = [
      "ภารกิจเขียน: เขียนย่อหน้า แล้วตรวจตามรายการ:",
      "(1) ประโยคแรกขึ้นต้นด้วย In my opinion,",
      "(2) เหตุผลข้อที่หนึ่งขึ้นต้นด้วย First,",
      "(3) นับคำให้ได้ 100-120 คำ",
      "แล้วอ่านเทียบกับย่อหน้าของแดนอีกครั้ง",
    ].join("\n");

    it("the first line is the only heading; the rest is not bold and not part of the heading", () => {
      render(<Instruction th={TH} />);
      const headings = screen.getAllByRole("heading");
      expect(headings).toHaveLength(1);
      expect(headings[0]).toHaveAccessibleName("ภารกิจเขียน: เขียนย่อหน้า แล้วตรวจตามรายการ:");
      expect(headings[0].tagName).toBe("H3");
      const after = screen.getByText("แล้วอ่านเทียบกับย่อหน้าของแดนอีกครั้ง");
      expect(after.tagName).toBe("P");
      expect(after.closest("h3")).toBeNull();
      expect(after.className).not.toMatch(/font-bold/);
    });

    it("lines that start with (n) form one real list, in order, text unchanged", () => {
      render(<Instruction th={TH} />);
      const list = screen.getByRole("list");
      // Explicit role: Safari VoiceOver drops list semantics from an <ol> whose list-style is none (Tailwind preflight).
      expect(list).toHaveAttribute("role", "list");
      const items = within(list).getAllByRole("listitem");
      expect(items.map((li) => li.textContent)).toEqual([
        "(1) ประโยคแรกขึ้นต้นด้วย In my opinion,",
        "(2) เหตุผลข้อที่หนึ่งขึ้นต้นด้วย First,",
        "(3) นับคำให้ได้ 100-120 คำ",
      ]);
      expect(list.closest("h3")).toBeNull();
    });

    it("English runs inside the list and paragraphs are marked lang=en, as in MixedText", () => {
      render(<Instruction th={TH} />);
      const items = within(screen.getByRole("list")).getAllByRole("listitem");
      expect(items[0].querySelector("[lang=en]")?.textContent).toBe("In my opinion");
      expect(items[1].querySelector("[lang=en]")?.textContent).toBe("First");
    });

    it("lines without (n) are paragraphs, and the English line stays right under the heading", () => {
      render(<Instruction th={"หัวข้อ\nย่อหน้าแรก\nย่อหน้าที่สอง"} en="Heading" />);
      expect(screen.queryByRole("list")).toBeNull();
      expect(screen.getByText("ย่อหน้าแรก").tagName).toBe("P");
      expect(screen.getByText("ย่อหน้าที่สอง").tagName).toBe("P");
      const en = screen.getByText("Heading");
      expect(en).toHaveAttribute("lang", "en");
      expect(screen.getByRole("heading").nextElementSibling).toBe(en);
    });
  });
});
