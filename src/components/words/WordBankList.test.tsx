import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { smallTargets } from "@/components/exercises/touch-target-check";
import type { WordBankEntry } from "@/lib/words/bank";
import { NO_FILTERS } from "@/lib/words/filters";
import { WORDS_PAGE_SIZE, WordBankList } from "./WordBankList";
import { lastWordsQuery } from "./last-query";

const entry = (id: string, over: Partial<WordBankEntry> = {}): WordBankEntry => ({
  id, word: id.slice(2), pos: null, th: "คำแปล", list: "3000", level: "A1", topics: ["home"], status: "not_started", ...over,
});
const many = (n: number) => Array.from({ length: n }, (_, i) => entry(`v-w${String(i).padStart(3, "0")}`));
const LEVELS = ["A1", "A2", "outside"];

const replaceState = vi.fn();
beforeEach(() => {
  replaceState.mockReset();
  vi.spyOn(window.history, "replaceState").mockImplementation(replaceState);
});
afterEach(() => vi.restoreAllMocks());

const list = () => screen.getByRole("list", { name: "รายการคำ" });
const rows = () => within(list()).queryAllByRole("listitem");

describe("WordBankList (/words)", () => {
  it("a row: the word (English), Thai gloss, level and status as text, linking to the word's page", () => {
    render(<WordBankList entries={[entry("v-ring", { word: "ring", pos: "verb", th: "(กริ่ง) ดัง", level: "A2", status: "learning" })]} levels={LEVELS} initial={NO_FILTERS} />);
    const link = within(list()).getByRole("link");
    expect(link).toHaveAttribute("href", "/words/v-ring");
    expect(within(link).getByText("ring")).toHaveAttribute("lang", "en");
    expect(within(link).getByText("คำกริยา")).toBeInTheDocument();
    expect(within(link).getByText("(กริ่ง) ดัง")).toBeInTheDocument();
    expect(within(link).getByText("A2")).toBeInTheDocument();
    expect(within(link).getByText("กำลังเรียน")).toBeInTheDocument();
  });

  it("a word outside the Oxford list shows that instead of a level", () => {
    render(<WordBankList entries={[entry("v-wake-up", { list: "none" })]} levels={LEVELS} initial={NO_FILTERS} />);
    expect(within(list()).getByText("นอก Oxford")).toBeInTheDocument();
  });

  it("shows the first page only, and แสดงเพิ่ม adds the next page", async () => {
    const user = userEvent.setup();
    render(<WordBankList entries={many(WORDS_PAGE_SIZE + 7)} levels={LEVELS} initial={NO_FILTERS} />);
    expect(rows()).toHaveLength(WORDS_PAGE_SIZE);
    expect(screen.getByRole("status")).toHaveTextContent(`พบ ${WORDS_PAGE_SIZE + 7} คำ`);
    await user.click(screen.getByRole("button", { name: "แสดงเพิ่ม (อีก 7 คำ)" }));
    expect(rows()).toHaveLength(WORDS_PAGE_SIZE + 7);
    expect(screen.queryByRole("button", { name: /แสดงเพิ่ม/ })).toBeNull();
  });

  it("filters by level, topic and status from the selects, and writes them to the URL", async () => {
    const user = userEvent.setup();
    const entries = [
      entry("v-bed", { topics: ["home"], status: "known" }),
      entry("v-price", { level: "A2", topics: ["shopping"] }),
      entry("v-rice", { level: "A2", topics: ["food_drink"], status: "known" }),
    ];
    render(<WordBankList entries={entries} levels={LEVELS} initial={NO_FILTERS} />);
    const level = screen.getByRole("combobox", { name: "ระดับ" });
    expect(within(level).getAllByRole("option").map((o) => o.textContent)).toEqual(["ทั้งหมด", "A1", "A2", "นอก Oxford 3000"]);
    await user.selectOptions(level, "A2");
    expect(rows().map((r) => r.textContent)).toEqual([expect.stringContaining("price"), expect.stringContaining("rice")]);
    expect(replaceState).toHaveBeenLastCalledWith(null, "", "/words?level=A2");
    await user.selectOptions(screen.getByRole("combobox", { name: "สถานะ" }), "known");
    expect(rows()).toHaveLength(1);
    expect(replaceState).toHaveBeenLastCalledWith(null, "", "/words?level=A2&status=known");
    await user.selectOptions(screen.getByRole("combobox", { name: "สถานะ" }), "");
    await user.selectOptions(screen.getByRole("combobox", { name: "หมวด" }), "shopping");
    expect(rows().map((r) => r.textContent)).toEqual([expect.stringContaining("price")]);
    expect(within(screen.getByRole("combobox", { name: "หมวด" })).getByRole("option", { name: "ซื้อของ" })).toBeInTheDocument();
  });

  it("search matches the English word or the Thai gloss; nothing found says so", async () => {
    const user = userEvent.setup();
    render(<WordBankList entries={[entry("v-rice", { th: "ข้าว" }), entry("v-bed", { th: "เตียง" })]} levels={LEVELS} initial={NO_FILTERS} />);
    const box = screen.getByRole("searchbox", { name: "ค้นหาคำ (อังกฤษหรือไทย)" });
    await user.type(box, "เตียง");
    expect(rows().map((r) => r.textContent)).toEqual([expect.stringContaining("bed")]);
    expect(replaceState).toHaveBeenLastCalledWith(null, "", `/words?q=${encodeURIComponent("เตียง")}`);
    await user.clear(box);
    await user.type(box, "zzz");
    expect(rows()).toHaveLength(0);
    expect(screen.getByText("ไม่พบคำที่ตรงกับตัวกรอง")).toBeInTheDocument();
  });

  it("starts from the filters of the URL (a linked view or a reload)", () => {
    render(<WordBankList entries={[entry("v-bed"), entry("v-price", { level: "A2" })]} levels={LEVELS} initial={{ ...NO_FILTERS, level: "A2" }} />);
    expect(screen.getByRole("combobox", { name: "ระดับ" })).toHaveValue("A2");
    expect(rows()).toHaveLength(1);
    expect(replaceState).not.toHaveBeenCalled();
  });

  it("touch targets are at least 44px", () => {
    const { container } = render(<WordBankList entries={many(WORDS_PAGE_SIZE + 1)} levels={LEVELS} initial={NO_FILTERS} />);
    expect(smallTargets(container)).toEqual([]);
  });
});

describe("WordBankList: the URL is the truth after a browser back", () => {
  afterEach(() => {
    window.sessionStorage.clear();
    window.history.pushState(null, "", "/");
  });

  it("starts from the filters in the address bar, not from the props of the first load", () => {
    window.history.pushState(null, "", "/words?level=A2");
    render(<WordBankList entries={[entry("v-one"), entry("v-two", { level: "A2" })]} levels={LEVELS} initial={NO_FILTERS} />);
    expect(rows()).toHaveLength(1);
    expect(screen.getByRole("combobox", { name: "ระดับ" })).toHaveValue("A2");
  });

  it("remembers the last filters for the way back from a word", async () => {
    render(<WordBankList entries={many(3)} levels={LEVELS} initial={NO_FILTERS} />);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "ระดับ" }), "A1");
    expect(lastWordsQuery()).toBe("?level=A1");
  });
});
