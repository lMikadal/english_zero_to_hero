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

  it("a sound with a drill file offers its drill; a sound without one says there is no sound drill yet", async () => {
    const point = (key: string, over: object) => ({
      angle: "phoneme", key, errorRate: 0.6, attempts: 6, status: "not_started", passedOn: null, tag: `weakness:${key}`, recommended: false, retests: [],
      label: { th: `เสียง ${key.slice(8)}`, en: null }, primary: null, secondary: null, note: null, ...over,
    });
    query.result = {
      today: "2026-06-15", fixed: [],
      points: [point("phoneme:th", { primary: "drill" }), point("phoneme:v", { note: "sound" })],
    } as unknown as WeakPointsPage;
    await show();
    expect(screen.getAllByRole("link").some((a) => a.getAttribute("href") === "/weak-points/drill?w=weakness%3Aphoneme%3Ath")).toBe(true);
    expect(screen.getAllByRole("link").some((a) => a.getAttribute("href")?.includes("phoneme%3Av"))).toBe(false);
    expect(screen.getByText(/ยังไม่มีบทฝึกเรื่องเสียง/)).toBeInTheDocument();
  });

  it("shows the database error screen when it cannot read", async () => {
    query.result = new Error("down");
    await show();
    expect(screen.getByRole("link", { name: /ลองใหม่/ })).toHaveAttribute("href", "/weak-points");
  });
});
