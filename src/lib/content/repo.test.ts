// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readContent } from "./loader";
import { allVocabEntries, getCheckpoint, getLesson, getJigsawCollection, getJigsawPicture, getPhonemeDrill, PHONEME_DRILL_FAILURE_TTL_MS, getTaughtWords, getTeachingDays, getVocabEntry, getVocabLookup, sharedHeadwordPos, vocabReader } from "./repo";

/** Raw colours a picture must refuse, built at run time: the colour guard (src/lib/theme/color-scan.test.ts) forbids colour literals in src/. */
const RAW_RED = ["#", "ff0000"].join("");

const tmp: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  while (tmp.length) fs.rmSync(tmp.pop()!, { recursive: true, force: true });
});
const realRoot = path.resolve(import.meta.dirname, "../../../content");

describe("getLesson", () => {
  it("loads a real lesson by day", () => {
    const l = getLesson(1);
    expect(l?.day).toBe(1);
    expect(l?.sections.length).toBeGreaterThan(0);
  });
  it("returns null for a day without a file and for days out of range", () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "repo-"));
    tmp.push(empty);
    expect(getLesson(1, empty)).toBeNull(); // a day without a file (never a real day number: content/ grows to 365)
    expect(getLesson(0)).toBeNull();
    expect(getLesson(366)).toBeNull();
    expect(getLesson(1.5)).toBeNull();
  });
  it("a missing file is null even when the lessons directory itself is missing", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "repo-"));
    tmp.push(root);
    expect(getLesson(1, root)).toBeNull();
  });
  it("throws for a file that exists but is invalid (never serves broken content)", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "repo-"));
    tmp.push(root);
    fs.mkdirSync(path.join(root, "lessons"));
    fs.writeFileSync(path.join(root, "lessons", "day-001.json"), "{}");
    expect(() => getLesson(1, root)).toThrow();
  });
});

describe("getVocabLookup", () => {
  it("returns word, th, ipa and the accepted spellings for the ids that exist and skips unknown ids", () => {
    const v = getVocabLookup(["v-cat", "v-nice", "v-colour", "v-does-not-exist"]);
    expect(Object.keys(v).sort()).toEqual(["v-cat", "v-colour", "v-nice"]);
    expect(v["v-cat"]).toEqual({
      word: "cat", th: expect.stringMatching(/[฀-๿]/), ipa: { us: expect.any(String), uk: expect.any(String) }, spellings: ["cat"],
      // what use_in_sentence needs: the forms the sentence check counts, and at most two examples as fallback model sentences
      pos: "noun", forms: expect.any(Object), examples: expect.any(Array),
    });
    expect(v["v-cat"].examples!.length).toBeLessThanOrEqual(2);
    expect(v["v-cat"].examples![0]).toEqual({ en: expect.any(String), th: expect.stringMatching(/[฀-๿]/) });
    expect(v["v-colour"].spellings).toEqual(["colour", "color"]); // what spell_word is graded against, on the device and on the server
  });
  it("returns an empty lookup for no ids", () => expect(getVocabLookup([])).toEqual({}));
  it("does not depend on lessons being valid: a broken lesson file does not break it", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "repo-"));
    tmp.push(root);
    fs.cpSync(path.join(realRoot, "vocab"), path.join(root, "vocab"), { recursive: true });
    fs.mkdirSync(path.join(root, "lessons"));
    fs.writeFileSync(path.join(root, "lessons", "day-001.json"), "not json");
    expect(Object.keys(getVocabLookup(["v-cat"], root))).toEqual(["v-cat"]);
  });
  it("skips an invalid vocab entry instead of throwing", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "repo-"));
    tmp.push(root);
    fs.mkdirSync(path.join(root, "vocab"));
    const good = JSON.parse(fs.readFileSync(path.join(realRoot, "vocab/oxford-3000/a1.json"), "utf8")).find((x: { id: string }) => x.id === "v-cat");
    fs.writeFileSync(path.join(root, "vocab", "x.json"), JSON.stringify([good, { id: "v-bad" }]));
    expect(Object.keys(getVocabLookup(["v-cat", "v-bad"], root))).toEqual(["v-cat"]);
  });
});

describe("the bank spans every folder under content/vocab/", () => {
  it("reads oxford-3000/ and outside-oxford/ (list none) as one bank, in repo.ts and in the loader", () => {
    expect(getVocabEntry("v-wake-up", realRoot)?.oxford).toEqual({ list: "none", level: "A1" });
    expect(getVocabEntry("v-cat", realRoot)?.oxford.list).toBe("3000");
    const { vocab } = readContent(realRoot);
    expect(new Set(vocab.map((v) => v.file.split("/").slice(-2, -1)[0]))).toEqual(new Set(["oxford-3000", "outside-oxford", "oxford-3000-bonus"]));
    expect(vocab.flatMap((v) => v.items).length).toBe(Object.keys(getVocabLookup(vocab.flatMap((v) => v.items.map((i) => i.id)), realRoot)).length);
  });
});

describe("getTaughtWords", () => {
  it("returns every word taught on or before the day (id -> word)", () => {
    const d1 = getTaughtWords(1);
    expect(d1.get("v-hello")).toBe("hello");
    expect(d1.has("v-where")).toBe(false); // taught on day 3
    const d3 = getTaughtWords(3);
    expect(d3.get("v-where")).toBe("where");
    expect(d3.get("v-bed")).toBe("bed"); // day 2
    expect(d3.has("v-goodbye")).toBe(false); // day 4
  });
  it("is cumulative on review days that teach nothing", () => {
    expect(getTaughtWords(7).size).toBe(getTaughtWords(5).size);
    expect(getTaughtWords(7).get("v-please")).toBe("please");
  });
  it("is empty for a day without lessons and for days out of range", () => {
    expect(getTaughtWords(0).size).toBe(0);
    expect(getTaughtWords(1000).size).toBe(getTaughtWords(365).size);
  });
  it("skips lesson files that are missing or broken instead of failing every attempt", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "repo-"));
    tmp.push(root);
    fs.cpSync(realRoot, root, { recursive: true });
    fs.writeFileSync(path.join(root, "lessons", "day-002.json"), "not json");
    const w = getTaughtWords(3, root);
    expect(w.has("v-hello")).toBe(true);
    expect(w.has("v-where")).toBe(true);
    expect(w.has("v-bed")).toBe(false);
  });
});

describe("getVocabEntry (what a review card shows)", () => {
  it("returns the whole entry (word, ipa for both accents, Thai, examples) or null", () => {
    const v = getVocabEntry("v-hello");
    expect(v?.word).toBe("hello");
    expect(v?.ipa.us.length).toBeGreaterThan(0);
    expect(v?.ipa.uk.length).toBeGreaterThan(0);
    expect(v?.examples[0].en.length).toBeGreaterThan(0);
    expect(getVocabEntry("v-does-not-exist")).toBeNull();
  });
});

describe("vocabReader (one index for many lookups)", () => {
  /** How many times the vocab tree was listed from its top directory. */
  const spyTreeReads = () => {
    const spy = vi.spyOn(fs, "readdirSync");
    return () => spy.mock.calls.filter(([dir]) => String(dir) === path.join(realRoot, "vocab")).length;
  };
  it("reads the vocabulary tree once for any number of lookups (outside production getVocabEntry rebuilds it every call)", () => {
    const reads = spyTreeReads();
    const get = vocabReader(realRoot);
    for (let i = 0; i < 500; i++) get("v-hello");
    expect(get("v-hello")?.word).toBe("hello");
    expect(get("v-does-not-exist")).toBeNull();
    expect(reads()).toBe(1);
  });
  it("single-entry behaviour of getVocabEntry is unchanged", () => {
    expect(vocabReader(realRoot)("v-cat")).toEqual(getVocabEntry("v-cat", realRoot));
  });
});

describe("getTaughtWords is in teaching order (day, then position in lesson.vocab)", () => {
  it("days 1 and 2: the five day 1 words in lesson order, then day 2's", () => {
    const ids = [...getTaughtWords(2).keys()];
    expect(ids.slice(0, 5)).toEqual([...(getLesson(1)?.vocab ?? [])]);
    expect(ids.slice(5)).toEqual([...(getLesson(2)?.vocab ?? [])]);
  });
});

describe("getCheckpoint", () => {
  const mk = () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "repo-"));
    tmp.push(root);
    return root;
  };
  const bi = { en: "Hello", th: "สวัสดี" };
  const valid = {
    afterDay: 30, cefr: "preA1", title: bi, estimatedMinutes: 30,
    sections: [{ skill: "listening", title: bi, weight: 100, reviewDays: [1],
      exercises: [{ id: "c030-listen-01", type: "dictation", instruction: { th: "ก" }, audioText: "Hello." }] }],
  };
  it("returns null when there is no file, even when the folder is missing", () => {
    expect(getCheckpoint(30, mk())).toBeNull();
    // the real content/: the first checkpoint day that has no file yet (found here, so a new checkpoint file does not break this test)
    const written = new Set(fs.readdirSync(path.join(realRoot, "checkpoints")));
    const missing = [30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360].find((d) => !written.has(`checkpoint-${String(d).padStart(3, "0")}.json`));
    if (missing !== undefined) expect(getCheckpoint(missing)).toBeNull();
  });
  it("returns null for days that are not checkpoint days", () => {
    expect(getCheckpoint(0)).toBeNull();
    expect(getCheckpoint(31)).toBeNull();
    expect(getCheckpoint(390)).toBeNull();
    expect(getCheckpoint(30.5)).toBeNull();
  });
  it("returns the parsed checkpoint", () => {
    const root = mk();
    fs.mkdirSync(path.join(root, "checkpoints"));
    fs.writeFileSync(path.join(root, "checkpoints", "checkpoint-030.json"), JSON.stringify(valid));
    expect(getCheckpoint(30, root)?.sections[0].weight).toBe(100);
  });
  it("throws for a file that exists but is invalid (never serves a broken test)", () => {
    const root = mk();
    fs.mkdirSync(path.join(root, "checkpoints"));
    fs.writeFileSync(path.join(root, "checkpoints", "checkpoint-030.json"), "{}");
    expect(() => getCheckpoint(30, root)).toThrow();
  });
});

describe("sharedHeadwordPos (the part of speech a card shows when two entries share a headword)", () => {
  const entry = (id: string, word: string, pos: string) => ({
    id, word, pos, oxford: { list: "3000", level: "A1" }, ipa: { us: "/x/", uk: "/x/" }, th: `คำ${id}`, topics: ["greetings"], examples: [{ en: "A.", th: "ก" }],
  });
  it("is the entry's pos when another entry of the bank or a bonus deck has the same headword (any case), null otherwise", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "repo-"));
    tmp.push(root);
    fs.mkdirSync(path.join(root, "vocab", "oxford-3000"), { recursive: true });
    fs.mkdirSync(path.join(root, "vocab", "oxford-3000-bonus"), { recursive: true });
    fs.writeFileSync(path.join(root, "vocab", "oxford-3000", "a1.json"), JSON.stringify([entry("v-ring", "ring", "verb"), entry("v-ring-noun", "ring", "noun"), entry("v-cat", "cat", "noun"), entry("v-address", "address", "noun")]));
    fs.writeFileSync(path.join(root, "vocab", "oxford-3000-bonus", "b2.json"), JSON.stringify([entry("v-address-verb", "Address", "verb")]));
    const pos = sharedHeadwordPos(root);
    const read = vocabReader(root);
    expect(pos(read("v-ring")!)).toBe("verb");
    expect(pos(read("v-ring-noun")!)).toBe("noun");
    expect(pos(read("v-address")!)).toBe("noun");
    expect(pos(read("v-address-verb")!)).toBe("verb");
    expect(pos(read("v-cat")!)).toBeNull();
  });
  it("on the real bank: ring has two entries, country one", () => {
    const pos = sharedHeadwordPos(realRoot);
    const read = vocabReader(realRoot);
    expect(pos(read("v-ring-noun")!)).toBe("noun");
    expect(pos(read("v-country")!)).toBeNull();
  });
});

describe("allVocabEntries (the word bank: every entry of every folder)", () => {
  it("returns every entry once, course words, words outside Oxford and bonus words alike", () => {
    const all = allVocabEntries();
    const ids = all.map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("v-hello"); // a course word
    expect(ids).toContain("v-afraid"); // a bonus word
    expect(all.some((v) => v.oxford.list === "none")).toBe(true);
    expect(all.find((v) => v.id === "v-hello")).toEqual(getVocabEntry("v-hello"));
  });
});

describe("getTeachingDays (vocab id -> the lesson day that teaches it)", () => {
  it("maps each course word to its day and leaves bonus words out", () => {
    const days = getTeachingDays();
    expect(days.get("v-hello")).toBe(1);
    expect(days.get("v-bed")).toBe(2);
    expect(days.get("v-where")).toBe(3);
    expect(days.has("v-afraid")).toBe(false);
  });
  it("a broken lesson file only loses its own words", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "repo-"));
    tmp.push(root);
    fs.cpSync(realRoot, root, { recursive: true });
    fs.writeFileSync(path.join(root, "lessons", "day-002.json"), "not json");
    const days = getTeachingDays(root);
    expect(days.get("v-hello")).toBe(1);
    expect(days.has("v-bed")).toBe(false);
    expect(days.get("v-where")).toBe(3);
  });
});

describe("getPhonemeDrill (the sound drill file of a phoneme code)", () => {
  const mk = () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "repo-"));
    tmp.push(root);
    return root;
  };
  const drill = {
    phoneme: "th", ipa: "/θ/", title: { en: "The sound /θ/", th: "เสียง /θ/" }, tipTh: "แลบลิ้น",
    exercises: [{ id: "pth-pair-01", type: "minimal_pair", instruction: { th: "ฟัง" }, phonemes: ["th"], difficulty: 1, pairs: [{ a: "three", b: "tree", answer: "a" }] }],
  };
  const put = (root: string, name: string, data: unknown) => {
    fs.mkdirSync(path.join(root, "drills"), { recursive: true });
    fs.writeFileSync(path.join(root, "drills", name), typeof data === "string" ? data : JSON.stringify(data));
  };
  it("returns null when there is no file (folder missing or not), and for a code that cannot be a file name", () => {
    const root = mk();
    expect(getPhonemeDrill("th", root)).toBeNull();
    put(root, "phoneme-v.json", { ...drill, phoneme: "v" });
    expect(getPhonemeDrill("th", root)).toBeNull();
    for (const code of ["", "used to", "-ed", "../lessons/day-001", "TH"]) expect(getPhonemeDrill(code, root)).toBeNull();
  });
  it("returns the parsed file", () => {
    const root = mk();
    put(root, "phoneme-th.json", drill);
    expect(getPhonemeDrill("th", root)?.exercises.map((e) => e.id)).toEqual(["pth-pair-01"]);
  });
  it("the real content has the /θ/ file", () => {
    expect(getPhonemeDrill("th")?.ipa).toBe("/θ/");
  });
  it("throws for a file that exists but is invalid (never serves a broken drill)", () => {
    const root = mk();
    put(root, "phoneme-th.json", "{}");
    expect(() => getPhonemeDrill("th", root)).toThrow();
  });
});

describe("getPhonemeDrill caches a broken file for a short time (production)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });
  const broken = () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "repo-"));
    tmp.push(root);
    fs.mkdirSync(path.join(root, "drills"));
    fs.writeFileSync(path.join(root, "drills", "phoneme-th.json"), "{ nope");
    return root;
  };
  it("reads and logs a broken file once, keeps failing without re-reading, and reads it again after the TTL", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.useFakeTimers({ toFake: ["Date"] });
    const root = broken();
    const file = path.join(root, "drills", "phoneme-th.json");
    const reads = vi.spyOn(fs, "readFileSync");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const count = () => reads.mock.calls.filter(([p]) => String(p) === file).length;
    for (let i = 0; i < 3; i++) expect(() => getPhonemeDrill("th", root)).toThrow();
    expect(count()).toBe(1);
    expect(log).toHaveBeenCalledTimes(1);
    fs.writeFileSync(file, JSON.stringify({ phoneme: "th", ipa: "/θ/", title: { en: "x", th: "เสียง" }, tipTh: "ลิ้น", exercises: [{ id: "pth-pair-01", type: "minimal_pair", instruction: { th: "ฟัง" }, phonemes: ["th"], difficulty: 1, pairs: [{ a: "three", b: "tree", answer: "a" }] }] }));
    expect(() => getPhonemeDrill("th", root)).toThrow(); // still inside the TTL
    vi.setSystemTime(Date.now() + PHONEME_DRILL_FAILURE_TTL_MS + 1);
    expect(getPhonemeDrill("th", root)?.phoneme).toBe("th");
    expect(count()).toBe(2);
  });
});

describe("getJigsawCollection and getJigsawPicture", () => {
  const frame = { d: "M 10 10 H 290 V 290 H 10 Z M 150 10 V 290 M 10 150 H 290", stroke: "fg", fill: "none", width: 3 };
  const valid = (n: number, word: string, fromDay = 1) => JSON.stringify({ n, word, meaningTh: "ภาพ", fromDay, shapes: [frame] });
  const rootWith = (files: Record<string, string>) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "repo-"));
    tmp.push(root);
    fs.mkdirSync(path.join(root, "jigsaw"));
    for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(root, "jigsaw", name), text);
    return root;
  };
  it("reads every picture of content/jigsaw/, ordered by n, with the full schema", () => {
    const root = rootWith({ "002-dog.json": valid(2, "dog", 2), "001-cat.json": valid(1, "cat") });
    expect(getJigsawCollection(root).map((p) => [p.n, p.word, p.fromDay])).toEqual([[1, "cat", 1], [2, "dog", 2]]);
    expect(getJigsawPicture(2, root)).toEqual(JSON.parse(valid(2, "dog", 2)));
  });
  it("is empty / null when the folder is missing or the picture does not exist", () => {
    const bare = fs.mkdtempSync(path.join(os.tmpdir(), "repo-"));
    tmp.push(bare);
    expect(getJigsawCollection(bare)).toEqual([]);
    expect(getJigsawPicture(1, bare)).toBeNull();
    const root = rootWith({ "001-cat.json": valid(1, "cat") });
    for (const n of [0, 2, 1.5, Number.NaN, 1000]) expect(getJigsawPicture(n, root), String(n)).toBeNull();
  });
  it.each([
    ["a file that is not JSON", { "001-cat.json": "{not json" }],
    ["n that differs from the name", { "001-cat.json": valid(2, "cat") }],
    ["a word that differs from the name", { "001-cat.json": valid(1, "dog") }],
    ["a raw colour", { "001-cat.json": JSON.stringify({ ...JSON.parse(valid(1, "cat")), shapes: [{ ...frame, stroke: RAW_RED }] }) }],
    ["a stray file", { "001-cat.json": valid(1, "cat"), "notes.txt": "x" }],
    ["a gap in n", { "001-cat.json": valid(1, "cat"), "003-dog.json": valid(3, "dog") }],
    ["fromDay going down", { "001-cat.json": valid(1, "cat", 3), "002-dog.json": valid(2, "dog", 2) }],
  ])("throws for %s (never serves a broken collection)", (_, files) => {
    const root = rootWith(files);
    expect(() => getJigsawCollection(root)).toThrow();
    expect(() => getJigsawPicture(1, root)).toThrow();
  });
  it("in production reads the folder once (cached)", () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      const root = rootWith({ "001-cat.json": valid(1, "cat") });
      const reads = vi.spyOn(fs, "readFileSync");
      for (let k = 0; k < 3; k++) {
        expect(getJigsawCollection(root)).toHaveLength(1);
        expect(getJigsawPicture(1, root)?.word).toBe("cat");
      }
      expect(reads.mock.calls.filter(([p]) => String(p).includes(path.join("jigsaw", "001-cat.json")))).toHaveLength(1);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("the real content/jigsaw/ pictures", () => {
  it("are word pictures numbered 1..n with no gap, in the order their words are taught", () => {
    const all = getJigsawCollection(realRoot);
    expect(all.length).toBeGreaterThanOrEqual(100);
    expect(all.map((p) => p.n)).toEqual(all.map((_, i) => i + 1));
    expect(new Set(all.map((p) => p.word)).size).toBe(all.length);
    for (let i = 1; i < all.length; i++) expect(all[i].fromDay).toBeGreaterThanOrEqual(all[i - 1].fromDay);
    // the first pictures belong to the first week, so a new learner has something to guess from day 1
    expect(all[0].fromDay).toBe(1);
    expect(all[2].fromDay).toBeLessThanOrEqual(7);
  });
});
