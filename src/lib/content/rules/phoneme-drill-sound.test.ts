// @vitest-environment node
// Rule "phoneme-drill", the sound of a file (docs/CONTENT_SCHEMA.md "คลังบทฝึกเสียง"): a vowel whose symbol differs by accent
// (ipaUk: /ɑː/ US, /ɒ/ UK) and a sound that is a sequence of phonemes (a cluster /st/, an ending /ɪz/), with more sequences of
// the same lesson (alsoIpa). Single-phoneme files keep the rules of phoneme-drill.test.ts.
import { describe, expect, it } from "vitest";
import type { LoadedPhonemeDrill } from "../loader";
import type { Exercise, PhonemeDrill, PhonemeDrillExercise, VocabItem } from "../schema";
import { buildContext } from "./context";
import { checkPhonemeDrillBalance, checkPhonemeDrillFiles, checkPhonemeDrillPairs } from "./phoneme-drill";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const w = (word: string, us: string, uk = us): VocabItem => ({ ...vocabItem({ id: `v-${word}`, word }), ipa: { us, uk } });
const BANK: VocabItem[] = [
  // the hot/box vowel: US /ɑː/, UK /ɒ/; father and car have /ɑː/ in both accents (the vowel of file "ar")
  w("hot", "/hɑːt/", "/hɒt/"), w("box", "/bɑːks/", "/bɒks/"), w("not", "/nɑːt/", "/nɒt/"), w("hat", "/hæt/"), w("hut", "/hʌt/"),
  w("cart", "/kɑːrt/", "/kɑːt/"), w("cat", "/kæt/"), w("father", "/ˈfɑːðər/", "/ˈfɑːðə/"), w("car", "/kɑːr/", "/kɑː/"), w("is", "/ɪz/"),
  w("my", "/maɪ/"), w("cup", "/kʌp/"), w("far", "/fɑːr/", "/fɑː/"), w("bath", "/bæθ/", "/bɑːθ/"), w("dance", "/dæns/", "/dɑːns/"),
  w("bad", "/bæd/"), w("man", "/mæn/"), w("hox", "/hɑːks/", "/hæks/"), { ...w("hox", "/hæks/", "/hɒks/"), id: "v-hox-noun" }, w("nut", "/nʌt/"), w("go", "/ɡoʊ/", "/ɡəʊ/"),
  // the home vowel: US /oʊ/, UK /əʊ/
  w("home", "/hoʊm/", "/həʊm/"), w("note", "/noʊt/", "/nəʊt/"), w("coat", "/koʊt/", "/kəʊt/"), w("caught", "/kɔːt/"),
  // clusters and endings
  w("stop", "/stɑːp/", "/stɒp/"), w("top", "/tɑːp/", "/tɒp/"), w("shop", "/ʃɑːp/", "/ʃɒp/"), w("step", "/step/"), w("stops", "/stɑːps/", "/stɒps/"),
  w("best", "/best/"), w("bet", "/bet/"), w("school", "/skuːl/"), w("cool", "/kuːl/"), w("spin", "/spɪn/"), w("pin", "/pɪn/"),
  w("sport", "/spɔːrt/", "/spɔːt/"), w("support", "/səˈpɔːrt/", "/səˈpɔːt/"), w("sit", "/sɪt/"), w("start", "/stɑːrt/", "/stɑːt/"),
  w("stand", "/stænd/"), w("speak", "/spiːk/"),
  w("three", "/θriː/"), w("tree", "/triː/"), w("free", "/friː/"), w("throw", "/θroʊ/", "/θrəʊ/"), w("row", "/roʊ/", "/rəʊ/"),
  w("watch", "/wɑːtʃ/", "/wɒtʃ/"), w("watches", "/ˈwɑːtʃɪz/", "/ˈwɒtʃɪz/"), w("watched", "/wɑːtʃt/", "/wɒtʃt/"), w("buses", "/ˈbʌsɪz/"), w("bus", "/bʌs/"),
  w("want", "/wɑːnt/", "/wɒnt/"), w("wanted", "/ˈwɑːntɪd/", "/ˈwɒntɪd/"), w("kid", "/kɪd/"), w("kit", "/kɪt/"), w("walked", "/wɔːkt/"),
  w("rapid", "/ˈræpɪd/"), w("rap", "/ræp/"), w("his", "/hɪz/"), w("hit", "/hɪt/"), w("hi", "/haɪ/"), w("it", "/ɪt/"), w("this", "/ðɪs/"),
  w("this is", "/ðɪs ɪz/"), w("bus top", "/bʌs tɑːp/", "/bʌs tɒp/"), w("bus op", "/bʌs ɑːp/", "/bʌs ɒp/"), w("middle", "/ˈmɪdl/"), w("mill", "/mɪl/"),
  w("waited", "/ˈweɪtɪd/"), w("wait", "/weɪt/"), w("slop", "/slɑːp/", "/slɒp/"), w("stay", "/steɪ/"), w("slay", "/sleɪ/"), w("say", "/seɪ/"),
];
const nn = (n: number) => String(n).padStart(2, "0");
const intro = (day: number, phoneme: string, ipa: string, examples: string[]): Exercise => ({ id: exId(day, "pron", 1), type: "phoneme_intro", instruction, phoneme, ipa, tipTh: "ปาก", examples });
const lessons = [
  lessonFile(4, [], [intro(4, "aa", "/ɑː/", ["hot", "box"])]), lessonFile(12, [], [intro(12, "ar", "/ɑː/", ["car", "far"])]),
  lessonFile(81, [], [intro(81, "ou", "/oʊ/", ["home"])]), lessonFile(43, [], [intro(43, "st", "/st/ /sk/ /sp/", ["start", "school", "speak"])]),
  lessonFile(44, [], [intro(44, "sl", "/sl/ /sm/ /sn/", ["sleep"])]), lessonFile(116, [], [intro(116, "thr", "/θr/", ["three"])]),
  lessonFile(51, [], [intro(51, "iz", "/ɪz/", ["watches"])]), lessonFile(53, [], [intro(53, "id", "/ɪd/", ["wanted"])]),
  lessonFile(15, [], [intro(15, "th", "/θ/", ["three"])]),
];
const ctxOf = (drill: PhonemeDrill, lessonFiles = lessons) => {
  const file: LoadedPhonemeDrill = { file: `content/drills/phoneme-${drill.phoneme}.json`, drill };
  return buildContext({ ...data(lessonFiles, [vocabFile(BANK)]), drills: [file] });
};
const drill = (phoneme: string, ipa: string, exercises: PhonemeDrillExercise[], over: Partial<PhonemeDrill> = {}): PhonemeDrill =>
  ({ phoneme, ipa, title: { en: "Sound", th: "เสียง" }, tipTh: "ปาก", exercises, ...over });
const pairs = (code: string, list: [string, string, "a" | "b"][]): PhonemeDrillExercise[] =>
  list.map(([a, b, answer], i) => ({ id: `p${code}-pair-${nn(i + 1)}`, type: "minimal_pair", instruction, phonemes: [code], difficulty: 1, pairs: [{ a, b, answer }] }));
const which = (code: string, n: number, audioText: string, choices: string[], answer: number, sym: string): PhonemeDrillExercise =>
  ({ id: `p${code}-listen-${nn(n)}`, type: "listen_choose", instruction, phonemes: [code], difficulty: 3, audioText, question: { en: `Which word has the sound ${sym}?`, th: `คำไหนมีเสียง ${sym}` }, choices, answer });
const ids = (ps: { id?: string }[]) => ps.map((p) => p.id);
const text = (ps: { message: string }[]) => ps.map((p) => p.message).join("\n");

describe("phoneme-drill: a vowel whose symbol differs by accent (ipaUk)", () => {
  it("without ipaUk, a pair of the hot vowel fails in the UK (today's behaviour) and the file is told to declare /ɒ/", () => {
    const d = drill("aa", "/ɑː/", pairs("aa", [["hot", "hat", "a"]]));
    expect(text(checkPhonemeDrillPairs(ctxOf(d)))).toMatch(/UK IPA \(\/hɒt\/ vs \/hæt\/\) is not \/ɑː\//);
    expect(text(checkPhonemeDrillFiles(ctxOf(d)))).toMatch(/"hot".*UK.*\/hɒt\/.*"ipaUk": "\/ɒ\/"/);
  });

  it("with ipaUk /ɒ/, the pair check reads /ɑː/ in the US IPA and /ɒ/ in the UK IPA", () => {
    const d = drill("aa", "/ɑː/", pairs("aa", [["hot", "hat", "a"], ["not", "nut", "b"], ["hut", "hot", "b"]]), { ipaUk: "/ɒ/", contrast: ["/æ/", "/ʌ/"] });
    expect(checkPhonemeDrillPairs(ctxOf(d))).toEqual([]);
    expect(checkPhonemeDrillFiles(ctxOf(d)).filter((p) => !/items|graded/.test(p.message))).toEqual([]);
  });

  it("a pair whose UK vowel is /ɑː/ (cart, the vowel of father and car) is not about the hot vowel", () => {
    const d = drill("aa", "/ɑː/", pairs("aa", [["cart", "cat", "a"]]), { ipaUk: "/ɒ/" });
    expect(text(checkPhonemeDrillPairs(ctxOf(d)))).toMatch(/UK IPA \(\/kɑːt\/ vs \/kæt\/\) is not \/ɒ\//);
  });

  it("'which word has /ɑː/': the answer has /ɑː/ in the US AND /ɒ/ in the UK (not father); a choice with either is not a distractor (not car)", () => {
    const d = drill("aa", "/ɑː/", [
      which("aa", 1, "My hat is hot.", ["hat", "hot", "My"], 1, "/ɑː/"),
      which("aa", 2, "My father is hot.", ["father", "hot", "My"], 0, "/ɑː/"),
      which("aa", 3, "My car is hot.", ["car", "hot", "My"], 1, "/ɑː/"),
    ], { ipaUk: "/ɒ/" });
    const out = checkPhonemeDrillPairs(ctxOf(d));
    expect(ids(out)).toEqual(["paa-listen-02", "paa-listen-03"]);
    expect(out[0].message).toMatch(/"father" has no \/ɑː\/ \(UK \/ɒ\/\)/);
    expect(out[1].message).toMatch(/"car" also has/);
  });

  it("the question may name the UK symbol too", () => {
    const d = drill("aa", "/ɑː/", [which("aa", 1, "My hat is hot.", ["hat", "hot", "My"], 1, "/ɒ/")], { ipaUk: "/ɒ/" });
    expect(checkPhonemeDrillPairs(ctxOf(d))).toEqual([]);
  });

  it("ipaUk must be what the bank has for the lesson's example words, and differ from ipa", () => {
    const wrong = drill("aa", "/ɑː/", [], { ipaUk: "/ɔː/" });
    expect(text(checkPhonemeDrillFiles(ctxOf(wrong)))).toMatch(/"hot".*\/hɒt\/.*\/ɔː\//);
    const same = drill("ar", "/ɑː/", [], { ipaUk: "/ɑː/" });
    expect(text(checkPhonemeDrillFiles(ctxOf(same)))).toMatch(/ipaUk.*same as ipa/);
    const notNeeded = drill("ar", "/ɑː/", [], { ipaUk: "/ɒ/" });
    expect(text(checkPhonemeDrillFiles(ctxOf(notNeeded)))).toMatch(/"car".*\/kɑː\/.*\/ɒ\//);
  });

  it("a contrast vowel that differs by accent is listed in both forms: note - not swaps /oʊ/ with /ɑː/ (US) and /əʊ/ with /ɒ/ (UK)", () => {
    const d = drill("ou", "/oʊ/", pairs("ou", [["note", "not", "a"], ["coat", "caught", "b"]]), { ipaUk: "/əʊ/", contrast: ["/ɑː/", "/ɒ/", "/ɔː/"] });
    expect(checkPhonemeDrillPairs(ctxOf(d))).toEqual([]);
    const usOnly = { ...d, contrast: ["/ɑː/", "/ɔː/"] };
    expect(text(checkPhonemeDrillPairs(ctxOf(usOnly)))).toMatch(/UK IPA.*\/əʊ\/ with \/ɒ\/.*not in contrast/);
  });

  it("balance counts the word with the sound in either accent's symbol", () => {
    const d = drill("aa", "/ɑː/", pairs("aa", [["hot", "hat", "a"], ["box", "cup", "a"]]), { ipaUk: "/ɒ/" });
    expect(text(checkPhonemeDrillBalance(ctxOf(d)))).toMatch(/2 of 2 minimal-pair answers.*\/ɑː\/ \(UK \/ɒ\/\)/);
  });
});

describe("phoneme-drill: a sound that is a sequence (cluster or ending)", () => {
  it("a cluster pair: the words are the same except inside the cluster, where one sound is dropped (stop - top, best - bet)", () => {
    const d = drill("st", "/st/", pairs("st", [["stop", "top", "a"], ["bet", "best", "b"]]));
    expect(checkPhonemeDrillPairs(ctxOf(d))).toEqual([]);
  });

  it("or /ə/ is put between two of its sounds (sport - support)", () => {
    const d = drill("st", "/st/", pairs("st", [["sport", "support", "a"]]), { alsoIpa: ["/sp/"] });
    expect(checkPhonemeDrillPairs(ctxOf(d))).toEqual([]);
  });

  it("or one of its sounds is swapped with a contrast sound (three - tree in a /θr/ file with contrast /t/; not free)", () => {
    const d = drill("thr", "/θr/", pairs("thr", [["three", "tree", "a"], ["three", "free", "a"], ["throw", "row", "a"]]), { contrast: ["/t/"] });
    const out = checkPhonemeDrillPairs(ctxOf(d));
    expect(ids(out)).toEqual(["pthr-pair-02"]);
    expect(out[0].message).toMatch(/\/θr\//);
  });

  it("a pair that differs outside the sequence, or by the whole cluster, or not at all inside it, is rejected", () => {
    const d = drill("st", "/st/", pairs("st", [["stop", "step", "a"], ["stop", "shop", "a"], ["stops", "stop", "a"], ["sit", "stop", "b"]]));
    expect(ids(checkPhonemeDrillPairs(ctxOf(d)))).toEqual(["pst-pair-01", "pst-pair-02", "pst-pair-03", "pst-pair-04"]);
  });

  it("the other sequences of the lesson count only when the file lists them in alsoIpa (school - cool is /sk/)", () => {
    const d = drill("st", "/st/", pairs("st", [["school", "cool", "a"], ["spin", "pin", "a"]]));
    expect(ids(checkPhonemeDrillPairs(ctxOf(d)))).toEqual(["pst-pair-01", "pst-pair-02"]);
    expect(checkPhonemeDrillPairs(ctxOf({ ...d, alsoIpa: ["/sk/", "/sp/"] }))).toEqual([]);
  });

  it("alsoIpa: only in a sequence file, only sequences the code's lessons teach", () => {
    expect(text(checkPhonemeDrillFiles(ctxOf(drill("st", "/st/", [], { alsoIpa: ["/sl/"] }))))).toMatch(/alsoIpa \/sl\/.*"st".*\/st\/ \/sk\/ \/sp\//);
    expect(text(checkPhonemeDrillFiles(ctxOf(drill("th", "/θ/", [], { alsoIpa: ["/st/"] }))))).toMatch(/alsoIpa.*sequence/);
    expect(text(checkPhonemeDrillFiles(ctxOf(drill("st", "/st/", [], { alsoIpa: ["/sk/"] }))))).not.toMatch(/alsoIpa/);
  });

  it("an ending (a sequence with a vowel): the whole ending is there or not, at the end of the word (watches - watch, wanted - want)", () => {
    const iz = drill("iz", "/ɪz/", pairs("iz", [["watch", "watches", "b"], ["buses", "bus", "a"]]));
    expect(checkPhonemeDrillPairs(ctxOf(iz))).toEqual([]);
    const id = drill("id", "/ɪd/", pairs("id", [["wanted", "want", "b"]]));
    expect(checkPhonemeDrillPairs(ctxOf(id))).toEqual([]);
  });

  it("an ending may be swapped for a one-sound ending of contrast (watches - watched with /t/), not anything else", () => {
    const d = drill("iz", "/ɪz/", pairs("iz", [["watches", "watched", "a"]]));
    expect(ids(checkPhonemeDrillPairs(ctxOf(d)))).toEqual(["piz-pair-01"]);
    expect(checkPhonemeDrillPairs(ctxOf({ ...d, contrast: ["/t/"] }))).toEqual([]);
  });

  it("an ending is not a cluster: kid - kit swaps a sound inside /ɪd/ but kid is not a word + the -ed ending", () => {
    const d = drill("id", "/ɪd/", pairs("id", [["kid", "kit", "a"], ["rapid", "rap", "a"]]), { contrast: ["/t/"] });
    const out = checkPhonemeDrillPairs(ctxOf(d));
    expect(ids(out)).toEqual(["pid-pair-01", "pid-pair-02"]);
    expect(out[0].message).toMatch(/"kid" ends in \/ɪd\/ but is not a word \+ the ending/);
    expect(out[1].message).toMatch(/"rapid" ends in \/ɪd\/ but is not a word \+ the ending/);
  });

  it("'which word has /st/': the answer has the sequence in a row in both accents, no other choice has it", () => {
    const d = drill("st", "/st/", [
      which("st", 1, "Sit at the top.", ["Sit", "top"], 0, "/st/"),
      which("st", 2, "Stop at the best shop.", ["Stop", "best", "shop"], 0, "/st/"),
      which("st", 3, "Stop and support me.", ["Stop", "support"], 0, "/st/"),
      which("st", 4, "Go to school.", ["Go", "school"], 1, "/sk/"),
    ], { alsoIpa: ["/sk/", "/sp/"] });
    const out = checkPhonemeDrillPairs(ctxOf(d));
    expect(ids(out)).toEqual(["pst-listen-01", "pst-listen-02"]);
    expect(out[0].message).toMatch(/"Sit" has no \/st\//);
    expect(out[1].message).toMatch(/"best" also has/);
  });

  it("balance: the word with the sound is the word with the whole sequence", () => {
    const d = drill("st", "/st/", pairs("st", [["stop", "top", "b"], ["best", "bet", "b"]]));
    expect(text(checkPhonemeDrillBalance(ctxOf(d)))).toMatch(/0 of 2 minimal-pair answers.*\/st\//);
  });
});

describe("phoneme-drill: review round 2 (holes in the sound rules)", () => {
  it("ending files: a choice that ends in the ending's sounds but is not a word + the ending (his, kid) is neither an answer nor a distractor", () => {
    const iz = drill("iz", "/ɪz/", [
      which("iz", 1, "His watches are here.", ["His", "watches"], 1, "/ɪz/"),
      which("iz", 2, "It is his.", ["It", "his"], 1, "/ɪz/"),
    ]);
    const out = checkPhonemeDrillPairs(ctxOf(iz));
    expect(ids(out)).toEqual(["piz-listen-01", "piz-listen-02"]);
    expect(out[0].message).toMatch(/"His" ends in \/ɪz\/ but is not a word \+ the ending/);
    const id = drill("id", "/ɪd/", [which("id", 1, "The kid waited.", ["kid", "waited"], 1, "/ɪd/")]);
    expect(text(checkPhonemeDrillPairs(ctxOf(id)))).toMatch(/"kid" ends in \/ɪd\/ but is not a word \+ the ending/);
  });

  it("ending files: the ending inside a word (middle) is not the ending: a fair distractor, and not a pair", () => {
    const d = drill("id", "/ɪd/", [which("id", 1, "The middle one waited.", ["middle", "waited"], 1, "/ɪd/"), ...pairs("id", [["middle", "mill", "a"]])]);
    expect(ids(checkPhonemeDrillPairs(ctxOf(d)))).toEqual(["pid-pair-01"]);
  });

  it("ending files: the balance counts only real endings (his is not the word with /ɪz/)", () => {
    const d = drill("iz", "/ɪz/", pairs("iz", [["watch", "watches", "b"], ["his", "hit", "a"]]));
    expect(checkPhonemeDrillBalance(ctxOf(d))).toEqual([]);
  });

  it("ending pairs are stem + ending by spelling too: wait - waited passes, rapid - rap does not", () => {
    const d = drill("id", "/ɪd/", pairs("id", [["wait", "waited", "b"], ["rapid", "rap", "a"]]));
    expect(ids(checkPhonemeDrillPairs(ctxOf(d)))).toEqual(["pid-pair-02"]);
  });

  it("sequence files: an entry of several words never matches (this is - this; no sequence across a word boundary)", () => {
    const iz = drill("iz", "/ɪz/", pairs("iz", [["this is", "this", "a"]]));
    expect(text(checkPhonemeDrillPairs(ctxOf(iz)))).toMatch(/several words/);
    const st = drill("st", "/st/", pairs("st", [["bus top", "bus op", "a"]]));
    expect(text(checkPhonemeDrillPairs(ctxOf(st)))).toMatch(/several words/);
  });

  it("files with ipaUk: a distractor with ANY of the target's symbols in EITHER accent is caught (bath has /ɑː/ in the UK)", () => {
    const d = drill("aa", "/ɑː/", [which("aa", 1, "Have a hot bath.", ["hot", "bath"], 0, "/ɑː/")], { ipaUk: "/ɒ/" });
    expect(text(checkPhonemeDrillPairs(ctxOf(d)))).toMatch(/"bath" also has/);
  });

  it("the answer's US and UK sound come from the same bank entry (no homograph mixing)", () => {
    const d = drill("aa", "/ɑː/", [which("aa", 1, "Hox is here.", ["Hox", "is"], 0, "/ɑː/")], { ipaUk: "/ɒ/" });
    expect(text(checkPhonemeDrillPairs(ctxOf(d)))).toMatch(/"Hox" has no/);
  });

  it("a cluster file swaps a sound only for a contrast sound (stop - slop, stay - slay fail without /l/ in contrast)", () => {
    const d = drill("st", "/st/", pairs("st", [["stop", "slop", "a"], ["stay", "slay", "a"], ["stay", "say", "a"]]));
    expect(ids(checkPhonemeDrillPairs(ctxOf(d)))).toEqual(["pst-pair-01", "pst-pair-02"]);
    expect(checkPhonemeDrillPairs(ctxOf({ ...d, contrast: ["/l/"] }))).toEqual([]);
  });

  it("ipaUk header check: a clear majority (2/3) of at least 2 checkable example words; dance and bath in ae do not demand ipaUk", () => {
    const ae = [lessonFile(1, [], [intro(1, "ae", "/æ/", ["cat", "bad", "man", "dance", "bath"])])];
    expect(checkPhonemeDrillFiles(ctxOf(drill("ae", "/æ/", []), ae)).filter((p) => /ipaUk|UK IPA/.test(p.message))).toEqual([]);
    const mixed = [lessonFile(4, [], [intro(4, "aa", "/ɑː/", ["hot", "father", "car"])])];
    const out = text(checkPhonemeDrillFiles(ctxOf(drill("aa", "/ɑː/", [], { ipaUk: "/ɒ/" }), mixed)));
    expect(out).toMatch(/1 of 3/);
    expect(out).toMatch(/"father" \(UK \/ˈfɑːðə\/\), "car" \(UK \/kɑː\/\)/);
    expect(text(checkPhonemeDrillFiles(ctxOf(drill("aa", "/ɑː/", []), mixed)))).not.toMatch(/ipaUk/);
    const most = [lessonFile(4, [], [intro(4, "aa", "/ɑː/", ["hot", "box", "not", "father"])])];
    expect(text(checkPhonemeDrillFiles(ctxOf(drill("aa", "/ɑː/", [], { ipaUk: "/ɒ/" }), most)))).not.toMatch(/ipaUk/);
    const few = [lessonFile(4, [], [intro(4, "aa", "/ɑː/", ["hot", "zzz"])])];
    expect(text(checkPhonemeDrillFiles(ctxOf(drill("aa", "/ɑː/", [], { ipaUk: "/ɒ/" }), few)))).toMatch(/at least 2/);
  });
});
