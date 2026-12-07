import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import OfflinePage, { metadata } from "./page";

// What the service worker shows for a page never opened on this device while there is no connection (docs/ARCHITECTURE.md 3.2).
describe("offline page", () => {
  it("says in Thai what happened and that answers already given are kept on this device, even if the app is closed", () => {
    render(<OfflinePage />);
    expect(screen.getByRole("heading", { level: 1, name: "ไม่มีการเชื่อมต่อ" })).toBeInTheDocument();
    const note = screen.getByText(/คำตอบที่ทำไปแล้วเก็บไว้ในเครื่องนี้/);
    expect(note).toHaveTextContent("ส่งให้เองเมื่อกลับมาออนไลน์");
    expect(note).not.toHaveTextContent("ถ้ายังไม่ปิดแอป");
    expect(metadata.title).toBe("ออฟไลน์ · English Zero to Hero");
  });

  // "ลองใหม่" reloads the address that was asked for (the address bar keeps it): e2e/offline.spec.ts taps it once online again.
  // Without JavaScript it is a plain link to the home page. React drops href="", so it cannot simply be a link to "here".
  it("offers 'ลองใหม่' and the home page, both usable without JavaScript", () => {
    render(<OfflinePage />);
    expect(screen.getByRole("link", { name: "ลองใหม่" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "กลับหน้าแรก" })).toHaveAttribute("href", "/");
  });
});
