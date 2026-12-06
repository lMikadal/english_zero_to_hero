import { describe, expect, it } from "vitest";
import { shownForms } from "./forms";

describe("shownForms (the forms on the word detail page)", () => {
  it("labels each form in Thai and keeps the English value, in the entry's order", () => {
    expect(shownForms({ past: "went", pastParticiple: "gone" })).toEqual([
      { key: "past", label: "อดีต (ช่อง 2)", value: "went", en: true },
      { key: "pastParticiple", label: "ช่อง 3", value: "gone", en: true },
    ]);
  });
  it("gradable is a note for the checker, not a form: left out", () => {
    expect(shownForms({ gradable: "no" })).toEqual([]);
  });
  it("the verb pattern is said in Thai", () => {
    expect(shownForms({ pattern: "ing" })).toEqual([{ key: "pattern", label: "ตามด้วย", value: "กริยาเติม -ing", en: false }]);
    expect(shownForms({ pattern: "to" })[0].value).toBe("to + กริยา");
    expect(shownForms({ pattern: "both" })[0].value).toBe("to + กริยา หรือ กริยาเติม -ing");
  });
  it("an unknown key keeps its own name", () => {
    expect(shownForms({ dual: "x" })).toEqual([{ key: "dual", label: "dual", value: "x", en: true }]);
  });
});
