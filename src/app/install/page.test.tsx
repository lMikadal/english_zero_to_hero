import { missingLangEn, thaiUnderEn } from "@/components/exercises/a11y-check";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import InstallPage from "./page";

describe("Install guide page /install", () => {
  it("has the title as h1 and one way back to the settings", () => {
    render(<InstallPage />);
    expect(screen.getByRole("heading", { level: 1, name: "ติดตั้งแอปลงหน้าจอโฮม" })).toBeInTheDocument();
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "/settings");
    expect(links[0]).toHaveAccessibleName("กลับไปหน้าตั้งค่า");
  });

  it("walks through Safari → share → เพิ่มไปยังหน้าจอโฮม → open from the icon, in order", () => {
    render(<InstallPage />);
    const steps = within(screen.getByRole("list", { name: "ขั้นตอนบน iPhone" })).getAllByRole("listitem").map((li) => li.textContent ?? "");
    expect(steps.length).toBeGreaterThanOrEqual(4);
    const at = (re: RegExp) => steps.findIndex((s) => re.test(s));
    expect(at(/Safari/)).toBe(0);
    expect(at(/แชร์/)).toBeGreaterThan(at(/Safari/));
    expect(at(/เพิ่มไปยังหน้าจอโฮม/)).toBeGreaterThan(at(/แชร์/));
    expect(at(/เปิดแอปจากไอคอน/)).toBe(steps.length - 1);
  });

  it("says plainly to open once from the new icon and that an icon added earlier keeps working", () => {
    render(<InstallPage />);
    expect(screen.getByText(/เปิดแอปจากไอคอนใหม่อย่างน้อยหนึ่งครั้ง/)).toBeInTheDocument();
    expect(screen.getByText(/ไอคอนที่เคยเพิ่มไว้ก่อนอัปเดตนี้ยังใช้ได้ตามเดิม/)).toBeInTheDocument();
  });

  it("has one line for Android and computers", () => {
    render(<InstallPage />);
    expect(screen.getByText(/Android/).closest("p")?.textContent).toMatch(/ติดตั้งแอป/);
  });

  it("keeps Thai out of lang=en and every Latin text under lang=en", () => {
    const { container } = render(<InstallPage />);
    expect(missingLangEn(container)).toEqual([]);
    expect(thaiUnderEn(container)).toEqual([]);
  });
});
