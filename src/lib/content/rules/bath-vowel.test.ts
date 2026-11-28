// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildContext } from "./context";
import { checkBathVowel } from "./bath-vowel";
import { data, lessonFile, vocabFile, vocabItem } from "./test-support";

const item = (word: string, us: string, uk: string) => ({ ...vocabItem({ id: `v-${word}`, word }), ipa: { us, uk } });
const run = (...items: ReturnType<typeof item>[]) => checkBathVowel(buildContext(data([lessonFile(1, [], [])], [vocabFile(items)])));

describe("bath-vowel (error): the UK vowel of last, ask, dance ... is /ɑː/, not /æ/", () => {
  it("flags a UK /æ/ in a BATH-set word", () => {
    for (const w of ["last", "class", "glass", "ask", "after", "afternoon", "dance", "fast", "laugh", "answer"]) {
      const out = run(item(w, "/læst/", "/læst/"));
      expect(out, w).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "bath-vowel", id: `v-${w}` });
      expect(out[0].message).toContain("/ɑː/");
    }
  });
  it("is quiet with /ɑː/ in the UK form (US /æ/ is right), and for words outside the list (cat, man)", () => {
    expect(run(item("last", "/læst/", "/lɑːst/"))).toEqual([]);
    expect(run(item("cat", "/kæt/", "/kæt/"), item("man", "/mæn/", "/mæn/"))).toEqual([]);
  });
});
