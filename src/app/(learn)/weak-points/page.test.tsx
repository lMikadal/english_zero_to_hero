import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WeakPointsPage } from "@/lib/server/drill-session";
import Page, { dynamic } from "./page";

const query = vi.hoisted(() => ({ result: null as unknown as WeakPointsPage | Error }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/server/current-user", () => ({ getCurrentUserId: async () => "local" }));
vi.mock("@/lib/server/drill-session", () => ({
  getWeakPointsPage: async () => {
    if (query.result instanceof Error) throw query.result;
    return query.result;
  },
}));

const show = async () => render(await Page());

describe("weak-points page", () => {
  beforeEach(() => {
    query.result = { today: "2026-06-15", points: [], fixed: [] };
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("is rendered per request", () => expect(dynamic).toBe("force-dynamic"));

  it("has its Thai heading, the rules in one line, the list and a way back, without the main menu", async () => {
    await show();
    expect(screen.getByRole("heading", { level: 1, name: "บทพัฒนาจุดอ่อน" })).toBeInTheDocument();
    expect(screen.getByText(/ผ่านบททดสอบ 2 ครั้งในคนละวัน/)).toBeInTheDocument();
    expect(screen.getByText(/ยังไม่พบจุดอ่อน/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "กลับไปหน้าพัฒนาการ" })).toHaveAttribute("href", "/progress");
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("shows the database error screen when it cannot read", async () => {
    query.result = new Error("down");
    await show();
    expect(screen.getByRole("link", { name: /ลองใหม่/ })).toHaveAttribute("href", "/weak-points");
  });
});
