import { describe, expect, it } from "vitest";
import type { WordBankEntry } from "./bank";
import { NO_FILTERS, filterWords, filtersFromSearch, filtersQuery, parseWordFilters } from "./filters";

const entry = (id: string, over: Partial<WordBankEntry> = {}): WordBankEntry => ({
  id, word: id.slice(2), pos: null, th: "คำ", list: "3000", level: "A1", topics: ["home"], status: "not_started", ...over,
});

describe("parseWordFilters (the URL query of /words)", () => {
  it("reads level, topic, status and q", () => {
    expect(parseWordFilters({ level: "B1", topic: "food_drink", status: "learning", q: " Rice " })).toEqual({ level: "B1", topic: "food_drink", status: "learning", q: "Rice" });
    expect(parseWordFilters({ level: "outside" }).level).toBe("outside");
  });
  it("ignores unknown or repeated values (a bad link shows everything rather than nothing)", () => {
    expect(parseWordFilters({ level: "Z9", topic: "cars", status: "done", q: ["a", "b"] })).toEqual(NO_FILTERS);
    expect(parseWordFilters({ level: ["A1", "A2"] })).toEqual(NO_FILTERS);
    expect(parseWordFilters({})).toEqual(NO_FILTERS);
  });
});

describe("filtersQuery (back into the URL)", () => {
  it("writes only the filters that are set, in a fixed order", () => {
    expect(filtersQuery(NO_FILTERS)).toBe("");
    expect(filtersQuery({ level: "A2", topic: "home", status: "known", q: "bed" })).toBe("?level=A2&topic=home&status=known&q=bed");
    expect(filtersQuery({ ...NO_FILTERS, q: "  " })).toBe("");
  });
  it("round-trips through parseWordFilters, Thai search text included", () => {
    const f = { level: "outside", topic: null, status: "not_started", q: "ข้าว" } as const;
    const params = Object.fromEntries(new URLSearchParams(filtersQuery(f)));
    expect(parseWordFilters(params)).toEqual(f);
  });
});

describe("filterWords", () => {
  const words = [
    entry("v-rice", { th: "ข้าว", topics: ["food_drink"], status: "known" }),
    entry("v-price", { th: "ราคา", level: "A2", topics: ["numbers_money", "shopping"], status: "learning" }),
    entry("v-bed", { th: "เตียง", list: "none", topics: ["home"] }),
  ];
  const ids = (f: Partial<typeof NO_FILTERS>) => filterWords(words, { ...NO_FILTERS, ...f }).map((e) => e.id);

  it("no filters: every word, in the given order", () => expect(ids({})).toEqual(["v-rice", "v-price", "v-bed"]));
  it("level uses the level key (a word outside Oxford is not in its estimated level)", () => {
    expect(ids({ level: "A1" })).toEqual(["v-rice"]);
    expect(ids({ level: "outside" })).toEqual(["v-bed"]);
  });
  it("topic matches any of the word's topics", () => expect(ids({ topic: "shopping" })).toEqual(["v-price"]));
  it("status", () => expect(ids({ status: "not_started" })).toEqual(["v-bed"]));
  it("search matches part of the English word (any case) or of the Thai gloss", () => {
    expect(ids({ q: "RICE" })).toEqual(["v-rice", "v-price"]);
    expect(ids({ q: "ราคา" })).toEqual(["v-price"]);
    expect(ids({ q: "zzz" })).toEqual([]);
  });
  it("filters combine (all must hold)", () => expect(ids({ q: "rice", status: "known" })).toEqual(["v-rice"]));
});

describe("filtersFromSearch", () => {
  it("reads the filters of a location.search string, and round-trips filtersQuery", () => {
    const f = { level: "A1", topic: null, status: "known" as const, q: "ข้าว" };
    expect(filtersFromSearch(filtersQuery(f))).toEqual(f);
    expect(filtersFromSearch("")).toEqual(NO_FILTERS);
  });
  it("ignores a repeated key, like parseWordFilters", () => {
    expect(filtersFromSearch("?level=A1&level=B1").level).toBeNull();
  });
});
