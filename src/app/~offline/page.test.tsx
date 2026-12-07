import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import OfflinePage, { metadata } from "./page";

// What the service worker shows for a page never opened on this device while there is no connection (docs/ARCHITECTURE.md 3.2).
describe("offline page", () => {
  it("says in Thai what happened and that answers already given wait in the open app", () => {
    render(<OfflinePage />);
    expect(screen.getByRole("heading", { level: 1, name: "ไม่มีการเชื่อมต่อ" })).toBeInTheDocument();
    expect(screen.getByText(/คำตอบที่ทำไปแล้วเก็บไว้ในแอป/)).toHaveTextContent("ส่งให้เองเมื่อกลับมาออนไลน์ ถ้ายังไม่ปิดแอป");
    expect(metadata.title).toBe("ออฟไลน์ · English Zero to Hero");
  });

  it("offers 'ลองใหม่' (reload the address asked for, a plain link that works without JavaScript) and the home page", () => {
    render(<OfflinePage />);
    expect(screen.getByRole("link", { name: "ลองใหม่" })).toHaveAttribute("href", "");
    expect(screen.getByRole("link", { name: "กลับหน้าแรก" })).toHaveAttribute("href", "/");
  });
});
