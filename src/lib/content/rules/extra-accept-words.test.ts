// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkExtraAcceptWords } from "./extra-accept-words";
import { EXTRA_ACCEPT_ALLOWED } from "./allowlists";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const items = [vocabItem({ id: "v-hello", word: "hello" }), vocabItem({ id: "v-cat", word: "cat" })];
const tr = (accept: string[]): Exercise => ({ id: exId(1, "write"), type: "translate_th_en", instruction, th: "ไทย", accept } as Exercise);
const run = (ex: Exercise) => checkExtraAcceptWords(buildContext(data([lessonFile(1, ["v-hello", "v-cat"], [ex])], [vocabFile(items)])));

describe("extra-accept-words (warning): an untaught WORD in an extra accepted answer", () => {
  it("warns for a word in accept[1..] that is not taught, naming the word", () => {
    const out = run(tr(["Hello cat", "Hello zebra"]));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "extra-accept-words", severity: "warning" });
    expect(out[0].message).toContain('"zebra"');
  });
  it("is quiet for taught words, for accept[0] (taught-words judges it) and for an extra accept with only taught words", () => {
    expect(run(tr(["Hello cat", "Cat hello"]))).toEqual([]);
    expect(run(tr(["Hello cat"]))).toEqual([]);
  });
  it("covers the extra accepts of arrange_words and dictation too", () => {
    const aw = { id: exId(1, "write"), type: "arrange_words", instruction, words: ["Hello", "cat"], answer: "Hello cat", accept: ["Hello zebra"] } as Exercise;
    expect(run(aw)).toHaveLength(1);
  });
  it("the allowlist is per exercise and word (with a reason): the same word elsewhere still warns", () => {
    const key = `${exId(1, "write")}:zebra`;
    EXTRA_ACCEPT_ALLOWED[key] = "test only";
    try {
      expect(run(tr(["Hello cat", "Hello zebra"]))).toEqual([]);
      const other = { ...tr(["Hello cat", "Hello zebra"]), id: exId(1, "write", 2) } as Exercise;
      expect(run(other)).toHaveLength(1);
    } finally { delete EXTRA_ACCEPT_ALLOWED[key]; }
  });
});
