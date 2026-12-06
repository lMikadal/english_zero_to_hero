import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Page from "./page";

const getBonusOverview = vi.hoisted(() => vi.fn());
vi.mock("@/db/client", () => ({ getDb: () => ({ marker: "db" }) }));
vi.mock("@/lib/server/current-user", () => ({ getCurrentUserId: async () => "local" }));
vi.mock("@/lib/bonus/server", () => ({ getBonusOverview }));
vi.mock("../access", () => ({ getAccent: async () => "uk" }));

const show = async () => render(await Page());

describe("bonus learn page", () => {
  beforeEach(() => {
    getBonusOverview.mockReset();
    getBonusOverview.mockResolvedValue({ decks: [], next: { level: "A1", ids: ["v-afraid", "v-become"] } });
  });

  it("teaches the next batch from the real content, with the learner's accent IPA and no main navigation", async () => {
    await show();
    expect(getBonusOverview).toHaveBeenCalledWith({ marker: "db" }, "local");
    expect(screen.getByRole("heading", { level: 1, name: "ชุดคำเสริม A1" })).toBeInTheDocument();
    expect(screen.getByText("คำที่ 1 / 2")).toBeInTheDocument();
    expect(screen.getByText("afraid")).toHaveAttribute("lang", "en");
    expect(screen.getByText("/əˈfreɪd/")).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("a word whose headword has another entry shows its part of speech in Thai (ring has a verb and a noun entry)", async () => {
    getBonusOverview.mockResolvedValue({ decks: [], next: { level: "A1", ids: ["v-ring-noun", "v-afraid"] } });
    await show();
    expect(screen.getByText("ring")).toHaveAttribute("lang", "en");
    expect(screen.getByText("คำนาม")).toBeInTheDocument();
  });

  it("nothing to learn (locked or finished): the empty state", async () => {
    getBonusOverview.mockResolvedValue({ decks: [], next: null });
    await show();
    expect(screen.getByText("ตอนนี้ไม่มีคำใหม่ให้เรียน")).toBeInTheDocument();
  });

  it("a database error shows the error screen with a retry link to /bonus", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    getBonusOverview.mockRejectedValue(new Error("db down"));
    await show();
    expect(screen.getByRole("alert")).toHaveTextContent("เชื่อมต่อฐานข้อมูลไม่ได้");
    expect(screen.getByRole("link", { name: "ลองใหม่" })).toHaveAttribute("href", "/bonus");
    err.mockRestore();
  });
});
