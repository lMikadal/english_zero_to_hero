import { describe, expect, it } from "vitest";
import { bankFileFor, joinEntries, setOxford, splitEntries } from "./bank-files";

const block = (id: string, list = "3000", level = "A1") =>
  `  {\n    "id": "${id}",\n    "word": "${id.slice(2)}",\n    "oxford": { "list": "${list}", "level": "${level}" },\n    "examples": [{ "en": "A.", "th": "ก" }]\n  }`;
const file = (...blocks: string[]) => `[\n${blocks.join(",\n")}\n]\n`;

describe("splitEntries / joinEntries", () => {
  it("splits a bank file into its entry blocks and joins them back byte for byte", () => {
    const text = file(block("v-cat"), block("v-dog"));
    const entries = splitEntries(text);
    expect(entries.map((e) => e.id)).toEqual(["v-cat", "v-dog"]);
    expect(joinEntries(entries.map((e) => e.text))).toBe(text);
  });

  it("writes an empty file as an empty array", () => {
    expect(joinEntries([])).toBe("[]\n");
  });

  it("refuses a file whose blocks do not parse back to the same entries", () => {
    expect(() => splitEntries('[\n  { "id": "v-cat", "nested": {\n  }\n  }\n]\n')).toThrow();
  });
});

describe("setOxford", () => {
  it("rewrites only the oxford object of the entry", () => {
    expect(setOxford(block("v-cat"), "none", "B1")).toBe(block("v-cat", "none", "B1"));
  });

  it("keeps the entry's own layout of the oxford object (compact or multi-line)", () => {
    expect(setOxford('    "oxford": {"list": "3000", "level": "A1"},', "3000", "A2")).toBe('    "oxford": {"list": "3000", "level": "A2"},');
    expect(setOxford('    "oxford": {\n      "list": "3000",\n      "level": "A1"\n    },', "none", "A1")).toBe('    "oxford": {\n      "list": "none",\n      "level": "A1"\n    },');
  });

  it("throws when the entry has no oxford object ", () => {
    expect(() => setOxford('  {\n    "id": "v-cat"\n  }', "3000", "A1")).toThrow(/v-cat|oxford/);
  });
});

describe("bankFileFor", () => {
  it("puts Oxford 3000 words in oxford-3000/<level>.json and the rest in outside-oxford/<level>.json", () => {
    expect(bankFileFor("3000", "B2")).toBe("oxford-3000/b2.json");
    expect(bankFileFor("none", "A2")).toBe("outside-oxford/a2.json");
  });
});
