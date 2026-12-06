import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WordBankData } from "@/lib/words/server";
import Page from "./page";

const getWordBank = vi.hoisted(() => vi.fn());
vi.mock("@/db/client", () => ({ getDb: () => ({ marker: "db" }) }));
vi.mock("@/lib/server/current-user", () => ({ getCurrentUserId: async () => "local" }));
vi.mock("@/lib/words/server", () => ({ getWordBank }));

const DATA: WordBankData = {
  entries: [
    { id: "v-bed", word: "bed", pos: null, th: "เตียง", list: "3000", level: "A1", topics: ["home"], status: "known" },
    { id: "v-price", word: "price", pos: null, th: "ราคา", list: "3000", level: "A2", topics: ["shopping"], status: "not_started" },
  ],
  summary: { met: 1, total: 2, byLevel: [{ level: "A1", met: 1, total: 1 }, { level: "A2", met: 0, total: 1 }] },
  levels: ["A1", "A2"],
};
const show = async (query: Record<string, string> = {}) => render(await Page({ searchParams: Promise.resolve(query) }));

describe("word bank page /words", () => {
  beforeEach(() => {
    getWordBank.mockReset();
    getWordBank.mockResolvedValue(DATA);
  });

  it("the heading, a way back to /practice, the Oxford 3000 card and the list, without the main navigation", async () => {
    await show();
    expect(getWordBank).toHaveBeenCalledWith({ marker: "db" }, "local");
    expect(screen.getByRole("heading", { level: 1, name: "คลังคำ" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ออก กลับไปหน้าฝึกเพิ่ม" })).toHaveAttribute("href", "/practice");
    expect(screen.getByRole("region", { name: "Oxford 3000" })).toHaveTextContent("เรียนแล้ว 1 / 2 คำ");
    expect(within(screen.getByRole("list", { name: "รายการคำ" })).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("starts from the filters in the URL; unknown values are ignored", async () => {
    await show({ level: "A2", status: "bogus" });
    expect(screen.getByRole("combobox", { name: "ระดับ" })).toHaveValue("A2");
    expect(screen.getByRole("combobox", { name: "สถานะ" })).toHaveValue("");
    expect(within(screen.getByRole("list", { name: "รายการคำ" })).getAllByRole("listitem")).toHaveLength(1);
  });

  it("a database error shows the error screen with a retry link that keeps the filters", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    getWordBank.mockRejectedValue(new Error("db down"));
    await show({ level: "A1" });
    expect(screen.getByRole("alert")).toHaveTextContent("เชื่อมต่อฐานข้อมูลไม่ได้");
    expect(screen.getByRole("link", { name: "ลองใหม่" })).toHaveAttribute("href", "/words?level=A1");
    err.mockRestore();
  });
});
