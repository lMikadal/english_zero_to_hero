import { describe, expect, it } from "vitest";
import { OUTSIDE_OXFORD } from "@/lib/progress/vocab";
import {
  OUTSIDE_LEVEL, STATUS_LABEL_TH, WORD_BANK_STATUSES, bankStatus, compareWords, levelKey, levelLabel, levelOptions, oxford3000Summary,
  type WordBankEntry,
} from "./bank";

const entry = (id: string, over: Partial<WordBankEntry> = {}): WordBankEntry => ({
  id, word: id.slice(2), pos: null, th: "คำ", list: "3000", level: "A1", topics: ["home"], status: "not_started", ...over,
});

describe("status of a word in the word bank (three states over the progress formula's four)", () => {
  it("no card = ยังไม่เรียน; learning or remembered = กำลังเรียน; known (รู้จริง) = จำได้แล้ว", () => {
    expect(bankStatus("not_started")).toBe("not_started");
    expect(bankStatus("learning")).toBe("learning");
    expect(bankStatus("remembered")).toBe("learning");
    expect(bankStatus("known")).toBe("known");
  });
  it("has a Thai label for every state, in filter order", () => {
    expect(WORD_BANK_STATUSES).toEqual(["not_started", "learning", "known"]);
    expect(STATUS_LABEL_TH).toEqual({ not_started: "ยังไม่เรียน", learning: "กำลังเรียน", known: "จำได้แล้ว" });
  });
});

describe("levels", () => {
  it("a word outside the Oxford lists has its own level key (the same key as the progress page)", () => {
    expect(OUTSIDE_LEVEL).toBe(OUTSIDE_OXFORD);
    expect(levelKey({ list: "none", level: "A1" })).toBe(OUTSIDE_LEVEL);
    expect(levelKey({ list: "3000", level: "B1" })).toBe("B1");
    expect(levelLabel(OUTSIDE_LEVEL)).toBe("นอก Oxford 3000");
    expect(levelLabel("A2")).toBe("A2");
  });
  it("levelOptions lists the levels the bank has, lowest first, outside-Oxford last", () => {
    const entries = [entry("v-a", { level: "B1" }), entry("v-b", { list: "none", level: "A1" }), entry("v-c", { level: "A1" }), entry("v-d", { level: "B1" })];
    expect(levelOptions(entries)).toEqual(["A1", "B1", OUTSIDE_LEVEL]);
  });
});

describe("oxford3000Summary", () => {
  it("counts words of the Oxford 3000 list only (course and bonus alike): met = has any card, per level lowest first", () => {
    const entries = [
      entry("v-a", { level: "A1", status: "known" }),
      entry("v-b", { level: "A1", status: "learning" }),
      entry("v-c", { level: "A1" }),
      entry("v-d", { level: "B2" }),
      entry("v-e", { list: "none", level: "A1", status: "known" }),
      entry("v-f", { list: "5000", level: "C1", status: "known" }),
    ];
    expect(oxford3000Summary(entries)).toEqual({
      met: 2,
      total: 4,
      byLevel: [{ level: "A1", met: 2, total: 3 }, { level: "B2", met: 0, total: 1 }],
    });
  });
  it("an empty bank is 0 / 0 with no levels", () => {
    expect(oxford3000Summary([])).toEqual({ met: 0, total: 0, byLevel: [] });
  });
});

describe("compareWords (the list order)", () => {
  it("alphabetical ignoring case, then by id (ring noun before ring verb)", () => {
    const list = [entry("v-ring-verb", { word: "ring" }), entry("v-Bob", { word: "Bob" }), entry("v-apple", { word: "apple" }), entry("v-ring-noun", { word: "ring" })];
    expect([...list].sort(compareWords).map((e) => e.id)).toEqual(["v-apple", "v-Bob", "v-ring-noun", "v-ring-verb"]);
  });
});
