// @vitest-environment node
// endingStatus: is a word "stem + the ending" (watches), a word that only sounds like it (his, kid), or neither?
import { describe, expect, it } from "vitest";
import { endingStatus } from "./drill-ending";
import type { DrillSound, Ipa } from "./drill-sound";

const IZ: DrillSound = { targets: [{ us: "ɪz", uk: "ɪz" }], sequence: true, ending: true, contrast: null, contrastText: "" };
const BANK: Record<string, Ipa[]> = {
  watch: [{ us: "/wɑːtʃ/", uk: "/wɒtʃ/" }], watches: [{ us: "/ˈwɑːtʃɪz/", uk: "/ˈwɒtʃɪz/" }],
  his: [{ us: "/hɪz/", uk: "/hɪz/" }], is: [{ us: "/ɪz/", uk: "/ɪz/" }], visit: [{ us: "/ˈvɪzɪt/", uk: "/ˈvɪzɪt/" }], goes: [{ us: "/ɡoʊz/", uk: "/ɡəʊz/" }],
};
const status = (w: string) => endingStatus(w, IZ, (x) => BANK[x] ?? null);

describe("endingStatus", () => {
  it("stem + ending by spelling and sound is the ending", () => {
    expect(status("watches")).toBe("ending");
  });
  it("a word that ends in the sounds without being stem + ending is fake", () => {
    expect(status("his")).toBe("fake");
  });
  it("a word that IS the ending's sounds (is /ɪz/) is fake too, not a neutral distractor", () => {
    expect(status("is")).toBe("fake");
  });
  it("the sounds in the middle of a word, or another ending, are neither", () => {
    expect(status("visit")).toBe("none");
    expect(status("goes")).toBe("none");
  });
});
