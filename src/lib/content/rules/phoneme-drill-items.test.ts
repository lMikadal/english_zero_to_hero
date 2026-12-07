// @vitest-environment node
// Rules on the items of the sound drill files (docs/CONTENT_SCHEMA.md "คลังบทฝึกเสียง"):
// - "phoneme-drill-instruction": a minimal_pair whose instruction names IPA symbols names every sound its pairs contrast;
// - "phoneme-drill-hard-finals": pairs whose contrast hangs on a weak final consonant are limited per item and per file.
import { describe, expect, it } from "vitest";
import type { LoadedPhonemeDrill } from "../loader";
import type { Exercise, PhonemeDrill, PhonemeDrillExercise, VocabItem } from "../schema";
import { buildContext } from "./context";
import { PHONEME_DRILL_HARD_FINALS_RULE, PHONEME_DRILL_INSTRUCTION_RULE, checkPhonemeDrillHardFinals, checkPhonemeDrillInstructions, hardFinalClass } from "./phoneme-drill-items";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const w = (word: string, us: string, uk = us): VocabItem => ({ ...vocabItem({ id: `v-${word}`, word }), ipa: { us, uk } });
const BANK: VocabItem[] = [
  w("price", "/praɪs/"), w("prize", "/praɪz/"), w("bus", "/bʌs/"), w("but", "/bʌt/"), w("four", "/fɔːr/", "/fɔː/"), w("force", "/fɔːrs/", "/fɔːs/"),
  w("watch", "/wɑːtʃ/", "/wɒtʃ/"), w("watches", "/ˈwɑːtʃɪz/", "/ˈwɒtʃɪz/"), w("watched", "/wɑːtʃt/", "/wɒtʃt/"),
  w("wild", "/waɪld/"), w("wide", "/waɪd/"), w("field", "/fiːld/"), w("feel", "/fiːl/"), w("feed", "/fiːd/"), w("hold", "/hoʊld/", "/həʊld/"),
  w("hole", "/hoʊl/", "/həʊl/"), w("cold", "/koʊld/", "/kəʊld/"), w("code", "/koʊd/", "/kəʊd/"), w("coal", "/koʊl/", "/kəʊl/"),
  w("world", "/wɜːrld/", "/wɜːld/"), w("word", "/wɜːrd/", "/wɜːd/"), w("gold", "/ɡoʊld/", "/ɡəʊld/"), w("goal", "/ɡoʊl/", "/ɡəʊl/"),
  w("build", "/bɪld/"), w("built", "/bɪlt/"), w("called", "/kɔːld/"), w("call", "/kɔːl/"), w("held", "/held/"), w("head", "/hed/"),
  w("send", "/send/"), w("sent", "/sent/"), w("went", "/went/"), w("when", "/wen/"), w("wet", "/wet/"), w("tent", "/tent/"), w("ten", "/ten/"),
  w("paint", "/peɪnt/"), w("pain", "/peɪn/"), w("meant", "/ment/"), w("men", "/men/"), w("hint", "/hɪnt/"), w("hit", "/hɪt/"),
  w("think", "/θɪŋk/"), w("thing", "/θɪŋ/"), w("guest", "/ɡest/"), w("guess", "/ɡes/"), w("east", "/iːst/"), w("eat", "/iːt/"),
  w("school", "/skuːl/"), w("cool", "/kuːl/"), w("stop", "/stɑːp/", "/stɒp/"), w("top", "/tɑːp/", "/tɒp/"), w("they", "/ðeɪ/"), w("us", "/ʌs/"), w("me", "/miː/"),
];
const nn = (n: number) => String(n).padStart(2, "0");
const intro = (day: number, phoneme: string, ipa: string): Exercise => ({ id: exId(day, "pron", 1), type: "phoneme_intro", instruction, phoneme, ipa, tipTh: "ปาก", examples: [] });
const lessons = [
  lessonFile(50, [], [intro(50, "s", "/s/")]), lessonFile(51, [], [intro(51, "iz", "/ɪz/")]), lessonFile(89, [], [intro(89, "ld", "/ld/")]),
  lessonFile(73, [], [intro(73, "nt", "/nt/")]), lessonFile(43, [], [intro(43, "st", "/st/ /sk/ /sp/")]),
];
const drill = (phoneme: string, ipa: string, exercises: PhonemeDrillExercise[], over: Partial<PhonemeDrill> = {}): PhonemeDrill =>
  ({ phoneme, ipa, title: { en: "Sound", th: "เสียง" }, tipTh: "ปาก", exercises, ...over });
const ctxOf = (d: PhonemeDrill) => {
  const file: LoadedPhonemeDrill = { file: `content/drills/phoneme-${d.phoneme}.json`, drill: d };
  return buildContext({ ...data(lessons, [vocabFile(BANK)]), drills: [file] });
};
let n = 0;
const item = (code: string, th: string, ...pairs: [string, string, "a" | "b"][]): PhonemeDrillExercise =>
  ({ id: `p${code}-pair-${nn(++n)}`, type: "minimal_pair", instruction: { th }, phonemes: [code], difficulty: 1, pairs: pairs.map(([a, b, answer]) => ({ a, b, answer })) });
const hear = (code: string, audioText: string, choices: string[], answer: number): PhonemeDrillExercise =>
  ({ id: `p${code}-listen-${nn(++n)}`, type: "listen_choose", instruction, phonemes: [code], difficulty: 2, audioText, question: { en: "Which word do you hear?", th: "ได้ยินคำไหน" }, choices, answer });
const ids = (ps: { id?: string }[]) => ps.map((p) => p.id);

describe("phoneme-drill-instruction: an instruction that names sounds names every sound its pairs contrast", () => {
  it("a single-sound file: the other sound of every swap must be named; an insertion needs the file's sound named", () => {
    const d = drill("s", "/s/", [
      item("s", "ฟังให้ดีว่าเป็น /s/ หรือ /z/", ["price", "prize", "a"], ["but", "bus", "b"]),
      item("s", "ฟังให้ดีว่าท้ายคำมีเสียง /s/ หรือไม่", ["four", "force", "b"]),
      item("s", "ฟังให้ดีว่าเป็น /z/ หรือไม่", ["four", "force", "a"]),
      item("s", "ฟังแล้วเลือกคำที่ได้ยิน", ["but", "bus", "a"], ["price", "prize", "b"]),
    ], { contrast: ["/z/", "/t/"] });
    const out = checkPhonemeDrillInstructions(ctxOf(d));
    expect(ids(out)).toEqual([d.exercises[0].id, d.exercises[2].id]);
    expect(out[0]).toMatchObject({ rule: PHONEME_DRILL_INSTRUCTION_RULE });
    expect(out[0].message).toMatch(/pairs\[1\] "but" - "bus".*\/t\//);
  });

  it("a single-sound file: an instruction that names only the file's own sound (has /s/ or not) fits any pair of the file", () => {
    const d = drill("s", "/s/", [
      item("s", "เลือกคำที่มีเสียง /s/ หรือไม่", ["price", "prize", "a"], ["but", "bus", "b"]),
      item("s", "ฟังให้ดีว่าท้ายคำเป็นเสียง /s/ เป็น /t/ หรือไม่มีเสียงท้าย", ["but", "bus", "b"], ["four", "force", "a"]),
    ], { contrast: ["/z/", "/t/"] });
    expect(ids(checkPhonemeDrillInstructions(ctxOf(d)))).toEqual([]);
  });

  it("a cluster file with alsoIpa: naming the other cluster of the family (/sk/) covers a pair that drops one of its sounds", () => {
    const d = drill("st", "/st/", [
      item("st", "ฟังให้ดีว่าต้นคำเป็น /sk/ ครบสองเสียงหรือไม่", ["school", "cool", "a"]),
      item("st", "ฟังให้ดีว่าต้นคำเป็น /st/ ครบสองเสียงหรือไม่", ["school", "cool", "a"]),
    ], { alsoIpa: ["/sk/"] });
    expect(ids(checkPhonemeDrillInstructions(ctxOf(d)))).toEqual([d.exercises[1].id]);
  });

  it("an ending file: naming /ɪz/ covers the ending there or not; a swap for /t/ must name /t/", () => {
    const d = drill("iz", "/ɪz/", [
      item("iz", "ฟังให้ดีว่าท้ายคำมีพยางค์ /ɪz/ หรือไม่", ["watch", "watches", "b"], ["watches", "watched", "a"]),
      item("iz", "ฟังให้ดีว่าเป็นพยางค์ /ɪz/ หรือเสียง /t/", ["watches", "watched", "b"]),
    ], { contrast: ["/t/"] });
    expect(ids(checkPhonemeDrillInstructions(ctxOf(d)))).toEqual([d.exercises[0].id]);
  });

  it("a cluster file: an instruction about the /d/ does not fit a pair that drops the /l/", () => {
    const d = drill("ld", "/ld/", [
      item("ld", "ฟังให้ดีว่าท้ายคำมี /d/ ต่อจาก l หรือไม่", ["field", "feel", "a"], ["wild", "wide", "b"]),
      item("ld", "ฟังให้ดีว่าท้ายคำครบทั้ง /ld/ หรือไม่", ["field", "feel", "a"], ["wild", "wide", "b"]),
    ]);
    const out = checkPhonemeDrillInstructions(ctxOf(d));
    expect(ids(out)).toEqual([d.exercises[0].id]);
    expect(out[0].message).toMatch(/"wild" - "wide".*\/l\//);
  });
});

describe("phoneme-drill-hard-finals: weak final consonants", () => {
  it("classifies a pair by the last sound of the longer word (and l after an r-vowel or /oʊ/)", () => {
    const ipa = (x: string) => BANK.filter((v) => v.word === x).map((v) => v.ipa);
    const cls = (a: string, b: string) => hardFinalClass(ipa(a), ipa(b));
    expect([cls("hole", "hold"), cls("code", "cold"), cls("word", "world"), cls("send", "sent"), cls("build", "built"), cls("call", "called")]).toEqual(["C", "C", "C", "C", "C", "C"]);
    expect([cls("when", "went"), cls("thing", "think"), cls("guess", "guest"), cls("ten", "tent")]).toEqual(["B", "B", "B", "B"]);
    expect([cls("wide", "wild"), cls("top", "stop"), cls("eat", "east"), cls("wet", "went"), cls("head", "held"), cls("feed", "field")]).toEqual([null, null, null, null, null, null]);
  });

  it("no item holds two hard pairs", () => {
    const d = drill("nt", "/nt/", [item("nt", "x", ["went", "when", "a"], ["ten", "tent", "b"]), item("nt", "x", ["went", "when", "a"], ["wet", "went", "b"])], { contrast: ["/d/"] });
    const out = checkPhonemeDrillHardFinals(ctxOf(d));
    expect(ids(out)).toEqual([d.exercises[0].id]);
    expect(out[0]).toMatchObject({ rule: PHONEME_DRILL_HARD_FINALS_RULE });
  });

  it("at most 4 graded items with a B pair and 2 with a C pair per file (4 C in ld); listen items count", () => {
    const b = drill("nt", "/nt/", [
      item("nt", "x", ["went", "when", "a"]), item("nt", "x", ["ten", "tent", "a"]), item("nt", "x", ["paint", "pain", "a"]),
      item("nt", "x", ["meant", "men", "a"]), hear("nt", "hint", ["hint", "hit"], 0), hear("nt", "went", ["went", "when"], 0),
      item("nt", "x", ["send", "sent", "a"]), item("nt", "x", ["sent", "send", "b"]),
    ], { contrast: ["/d/"] });
    const out = checkPhonemeDrillHardFinals(ctxOf(b)).map((p) => p.message).join("\n");
    expect(out).toMatch(/5 graded items.*B.*at most 4/);
    expect(out).not.toMatch(/C pair/);
    const c = drill("ld", "/ld/", [item("ld", "x", ["hold", "hole", "a"]), item("ld", "x", ["gold", "goal", "a"]), item("ld", "x", ["cold", "coal", "a"]), item("ld", "x", ["field", "feel", "a"])]);
    expect(checkPhonemeDrillHardFinals(ctxOf(c))).toEqual([]);
    const c5 = { ...c, exercises: [...c.exercises, item("ld", "x", ["build", "built", "a"])] };
    expect(checkPhonemeDrillHardFinals(ctxOf(c5)).map((p) => p.message).join("\n")).toMatch(/5 graded items.*C.*at most 4/);
  });

  it("a sentence where the d after l is followed by a vowel links it (They called us.): not counted; before a consonant it is", () => {
    const linked = drill("ld", "/ld/", [hear("ld", "They called us.", ["called", "call"], 0), hear("ld", "They call us.", ["called", "call"], 1)]);
    expect(checkPhonemeDrillHardFinals(ctxOf(linked))).toEqual([]);
    const lost = drill("ld", "/ld/", [1, 2, 3, 4, 5].map((k) => hear("ld", k % 2 ? "They called me." : "They call me.", ["called", "call"], k % 2 ? 0 : 1)));
    expect(checkPhonemeDrillHardFinals(ctxOf(lost)).map((p) => p.message).join("\n")).toMatch(/5 graded items.*C/);
  });

  it("single-sound files are not judged by this rule", () => {
    const d = drill("s", "/s/", [item("s", "x", ["but", "bus", "a"], ["price", "prize", "b"])], { contrast: ["/z/", "/t/"] });
    expect(checkPhonemeDrillHardFinals(ctxOf(d))).toEqual([]);
  });
});
