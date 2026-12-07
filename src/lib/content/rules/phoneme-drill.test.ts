// @vitest-environment node
// Rule "phoneme-drill": the sound drill files content/drills/phoneme-<code>.json (docs/CONTENT_SCHEMA.md "คลังบทฝึกเสียง").
import { describe, expect, it } from "vitest";
import type { LoadedPhonemeDrill } from "../loader";
import type { Exercise, PhonemeDrill, PhonemeDrillExercise, VocabItem } from "../schema";
import { checkContent } from "../validate";
import { checkContentRules } from ".";
import { buildContext } from "./context";
import { PHONEME_DRILL_RULE, checkPhonemeDrillBalance, checkPhonemeDrillCopies, checkPhonemeDrillFiles, checkPhonemeDrillPairs, checkPhonemeDrillShared, checkPhonemeDrillWords } from "./phoneme-drill";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const w = (word: string, us: string, uk = us, extra: Partial<VocabItem> = {}): VocabItem => ({ ...vocabItem({ id: `v-${word}`, word }), ipa: { us, uk }, ...extra });
const BANK: VocabItem[] = [
  w("three", "/θriː/"), w("tree", "/triː/"), w("free", "/friː/"), w("thank", "/θæŋk/"), w("tank", "/tæŋk/"), w("think", "/θɪŋk/"),
  w("sink", "/sɪŋk/"), w("thin", "/θɪn/"), w("tin", "/tɪn/"), w("thing", "/θɪŋ/"), w("sing", "/sɪŋ/"), w("thick", "/θɪk/"),
  w("sick", "/sɪk/"), w("mouth", "/maʊθ/"), w("mouse", "/maʊs/"), w("both", "/boʊθ/", "/bəʊθ/"), w("boat", "/boʊt/", "/bəʊt/"),
  w("through", "/θruː/"), w("true", "/truː/"), w("path", "/pæθ/", "/pɑːθ/"), w("pass", "/pæs/", "/pɑːs/"), w("sin", "/sɪn/"),
  w("mother", "/ˈmʌðər/", "/ˈmʌðə/"), w("this", "/ðɪs/"), w("my", "/maɪ/"), w("ten", "/ten/"), w("cat", "/kæt/"),
  w("have", "/hæv/", "/hæv/", { forms: { thirdPerson: "has" } }), w("brother", "/ˈbrʌðər/", "/ˈbrʌðə/", { forms: { plural: "brothers" } }),
];
const PAIRS: [string, string][] = [["three", "tree"], ["thank", "tank"], ["think", "sink"], ["thin", "tin"], ["thing", "sing"], ["thick", "sick"], ["mouth", "mouse"], ["both", "boat"]];
const SAY = ["three", "thank", "think", "thin", "thing", "thick", "mouth", "both"];
const nn = (n: number) => String(n).padStart(2, "0");
const pairEx = (n: number, a: string, b: string, over: Partial<PhonemeDrillExercise> = {}): PhonemeDrillExercise =>
  ({ id: `pth-pair-${nn(n)}`, type: "minimal_pair", instruction, phonemes: ["th"], difficulty: 1, pairs: [{ a, b, answer: "a" }], ...over }) as PhonemeDrillExercise;
const listenEx = (n: number, audioText: string, choices: string[], answer: number, over: Partial<PhonemeDrillExercise> = {}): PhonemeDrillExercise =>
  ({ id: `pth-listen-${nn(n)}`, type: "listen_choose", instruction, phonemes: ["th"], difficulty: 2, audioText, question: { en: "Which word do you hear?", th: "ได้ยินคำไหน" }, choices, answer, ...over }) as PhonemeDrillExercise;
const sayEx = (n: number, text: string, over: Partial<PhonemeDrillExercise> = {}): PhonemeDrillExercise =>
  ({ id: `pth-say-${nn(n)}`, type: "repeat_after_me", instruction, phonemes: ["th"], difficulty: 1, text, ...over }) as PhonemeDrillExercise;

/** A valid file: 8 minimal pairs, 8 listen items (16 graded), 8 repeats = 24 items. */
function validDrill(): PhonemeDrill {
  return {
    phoneme: "th", ipa: "/θ/", contrast: ["/t/", "/s/"], title: { en: "The sound /θ/", th: "เสียง /θ/" }, tipTh: "แลบลิ้นแล้วเป่าลม",
    exercises: [
      // half the answers are the /θ/ word (a), half the other word (b): rule "answer balance"
      ...PAIRS.map(([a, b], i) => pairEx(i + 1, a, b, { pairs: [{ a, b, answer: i % 2 ? "b" : "a" }] } as Partial<PhonemeDrillExercise>)),
      ...PAIRS.map(([a, b], i) => listenEx(i + 1, i % 2 ? a : b, [a, b], i % 2 ? 0 : 1)),
      ...SAY.map((t, i) => sayEx(i + 1, t)),
    ],
  };
}
const intro: Exercise = { id: exId(1, "pron", 1), type: "phoneme_intro", instruction, phoneme: "th", ipa: "/θ/", tipTh: "ลิ้น", examples: ["three"] };
const drillFile = (drill: PhonemeDrill, code = drill.phoneme): LoadedPhonemeDrill => ({ file: `content/drills/phoneme-${code}.json`, drill });
const ctxOf = (drills: LoadedPhonemeDrill[], lessonExercises: Exercise[] = [intro], bank = BANK) =>
  buildContext({ ...data([lessonFile(1, [], lessonExercises)], [vocabFile(bank)]), drills });
const messages = (ps: { message: string }[]) => ps.map((p) => p.message).join("\n");
const all = (drill: PhonemeDrill, lessonExercises?: Exercise[]) => {
  const ctx = ctxOf([drillFile(drill)], lessonExercises);
  return [checkPhonemeDrillFiles, checkPhonemeDrillWords, checkPhonemeDrillPairs, checkPhonemeDrillBalance, checkPhonemeDrillCopies, checkPhonemeDrillShared].flatMap((r) => r(ctx));
};

describe("phoneme-drill: a valid file", () => {
  it("passes every drill rule and the whole rule set", () => {
    expect(all(validDrill())).toEqual([]);
    const errors = checkContentRules({ ...data([lessonFile(1, [], [intro])], [vocabFile(BANK)]), drills: [drillFile(validDrill())] }).filter((p) => p.file.startsWith("content/drills/") && p.severity !== "warning");
    expect(errors).toEqual([]);
  });
});

describe("phoneme-drill: the file (code, size, tags, ids)", () => {
  it("the code must be one that a lesson's phoneme_intro declares, with the same sound", () => {
    const out = checkPhonemeDrillFiles(ctxOf([drillFile(validDrill())], [{ ...intro, phoneme: "dh", ipa: "/ð/" }]));
    expect(out[0]).toMatchObject({ rule: PHONEME_DRILL_RULE, file: "content/drills/phoneme-th.json" });
    expect(messages(out)).toMatch(/no lesson.*phoneme_intro.*"th"/);
    expect(messages(checkPhonemeDrillFiles(ctxOf([drillFile({ ...validDrill(), ipa: "/ð/" })])))).toMatch(/\/ð\/.*\/θ\//);
  });

  it("needs at least 24 items (enforced: 24) and at least 16 graded ones (enforced: 16)", () => {
    const d = validDrill();
    expect(messages(checkPhonemeDrillFiles(ctxOf([drillFile({ ...d, exercises: d.exercises.slice(0, 23) })])))).toMatch(/23 items.*at least 24/);
    // 15 graded + 9 repeats = 24
    const fewGraded = { ...d, exercises: [...d.exercises.slice(0, 15), ...d.exercises.slice(16), sayEx(9, "thin, thick")] };
    const out = messages(checkPhonemeDrillFiles(ctxOf([drillFile(fewGraded)])));
    expect(out).toMatch(/15 graded.*at least 16/);
    expect(out).not.toMatch(/at least 24/);
  });

  it("every item names the file's sound in phonemes", () => {
    const d = validDrill();
    d.exercises[0] = { ...d.exercises[0], phonemes: ["dh"] };
    const out = checkPhonemeDrillFiles(ctxOf([drillFile(d)]));
    expect(out.map((p) => p.id)).toEqual(["pth-pair-01"]);
    expect(out[0].message).toContain('"th"');
  });

  it("an id carries the file's code and the kind of its type", () => {
    const d = validDrill();
    d.exercises[0] = { ...d.exercises[0], id: "pdh-pair-01" };
    d.exercises[1] = { ...d.exercises[1], id: "pth-say-20" };
    const out = checkPhonemeDrillFiles(ctxOf([drillFile(d)]));
    expect(out.map((p) => p.id)).toEqual(["pdh-pair-01", "pth-say-20"]);
    expect(out[0].message).toContain("pth-");
    expect(out[1].message).toContain("pth-pair-");
  });

  it("ids are unique against lessons, checkpoints and other drill files (checkContent)", () => {
    const d = validDrill();
    const twin = { ...validDrill(), exercises: [d.exercises[0]] };
    const out = checkContent({ ...data([lessonFile(1, [], [intro])], [vocabFile(BANK)]), drills: [drillFile(d), { file: "content/drills/phoneme-x.json", drill: twin }] });
    expect(messages(out)).toMatch(/duplicate exercise id pth-pair-01 \(also in content\/drills\/phoneme-th\.json\)/);
  });

  it("checkContent also runs the answer checks on drill items (duplicate choice, answer out of range)", () => {
    const d = validDrill();
    d.exercises[8] = listenEx(1, "tree", ["tree", "Tree"], 0);
    d.exercises[9] = listenEx(2, "thank", ["thank", "tank"], 5);
    const out = checkContent({ ...data([lessonFile(1, [], [intro])], [vocabFile(BANK)]), drills: [drillFile(d)] });
    expect(messages(out)).toMatch(/duplicate choice "tree"/);
    expect(messages(out)).toMatch(/answer 5 is not an index/);
  });
});

describe("phoneme-drill: words (a vocab entry or the file's glossary)", () => {
  it("a pair word, a choice and a one-word repeat need IPA: a bank headword or a glossary word", () => {
    const d = validDrill();
    d.exercises[7] = pairEx(8, "tenth", "tent");
    const out = checkPhonemeDrillWords(ctxOf([drillFile(d)]));
    expect(out.map((p) => p.id)).toEqual(["pth-pair-08"]);
    expect(out[0].message).toMatch(/"tenth".*"tent".*glossary/);
    const glossed: PhonemeDrill = { ...d, glossary: { tenth: { ipa: { us: "/tenθ/", uk: "/tenθ/" }, th: "ที่สิบ" }, tent: { ipa: { us: "/tent/", uk: "/tent/" }, th: "เต็นท์" } } };
    expect(checkPhonemeDrillWords(ctxOf([drillFile(glossed)]))).toEqual([]);
  });

  it("sentence words may be inflected forms of an entry; a word nobody knows is an error", () => {
    const d = validDrill();
    d.exercises[8] = listenEx(1, "My brother has three cats.", ["brother", "three", "mother"], 1, { question: { en: "Which word has /θ/?", th: "คำไหนมีเสียง /θ/" } });
    const out = checkPhonemeDrillWords(ctxOf([drillFile(d)]));
    expect(out.map((p) => p.id)).toEqual(["pth-listen-01"]);
    expect(out[0].message).toContain('"cats"');
    expect(out[0].message).not.toContain('"has"');
    expect(out[0].message).not.toContain('"brother"');
  });

  it("a repeat of more than one word needs its own ipa", () => {
    const d = validDrill();
    d.exercises[16] = sayEx(1, "Thank my mother.");
    expect(messages(checkPhonemeDrillWords(ctxOf([drillFile(d)])))).toMatch(/more than one word.*ipa/);
    d.exercises[16] = sayEx(1, "Thank my mother.", { ipa: "/θæŋk maɪ ˈmʌðər/" } as Partial<PhonemeDrillExercise>);
    expect(checkPhonemeDrillWords(ctxOf([drillFile(d)]))).toEqual([]);
  });

  it("a glossary word must not be a bank word (use the entry) and must be used", () => {
    const d: PhonemeDrill = { ...validDrill(), glossary: { three: { ipa: { us: "/θriː/", uk: "/θriː/" }, th: "สาม" }, moth: { ipa: { us: "/mɔːθ/", uk: "/mɒθ/" }, th: "ผีเสื้อกลางคืน" } } };
    const out = messages(checkPhonemeDrillWords(ctxOf([drillFile(d)])));
    expect(out).toMatch(/glossary "three".*vocab entry/);
    expect(out).toMatch(/glossary "moth".*not used/);
  });
});

describe("phoneme-drill: minimal pairs and listen items really practise the sound", () => {
  it("a pair must differ by exactly one sound in US and UK IPA, and that sound is the file's (substitution or insertion)", () => {
    const d = validDrill();
    d.exercises[0] = pairEx(1, "tin", "sin");
    d.exercises[1] = pairEx(2, "three", "cat");
    const out = checkPhonemeDrillPairs(ctxOf([drillFile(d)]));
    expect(out.map((p) => p.id)).toEqual(["pth-pair-01", "pth-pair-02"]);
    expect(out[0].message).toMatch(/\/θ\//);
    expect(out[1].message).toMatch(/exactly one sound/);
  });

  it("an insertion or deletion of the sound counts (ten - tenth)", () => {
    const d: PhonemeDrill = { ...validDrill(), glossary: { tenth: { ipa: { us: "/tenθ/", uk: "/tenθ/" }, th: "ที่สิบ" } } };
    d.exercises[0] = pairEx(1, "ten", "tenth");
    expect(checkPhonemeDrillPairs(ctxOf([drillFile(d)]))).toEqual([]);
  });

  it("with contrast, a swap must be with one of the contrast sounds (three - free is /f/, not /t/ or /s/)", () => {
    const d = validDrill();
    d.exercises[0] = pairEx(1, "three", "free");
    expect(messages(checkPhonemeDrillPairs(ctxOf([drillFile(d)])))).toMatch(/\/f\/.*contrast/);
    expect(checkPhonemeDrillPairs(ctxOf([drillFile({ ...d, contrast: undefined })]))).toEqual([]);
  });

  it("a listen item's answer is what the audio says", () => {
    const d = validDrill();
    d.exercises[8] = listenEx(1, "tree", ["three", "tree"], 0);
    expect(messages(checkPhonemeDrillPairs(ctxOf([drillFile(d)])))).toMatch(/answer "three".*audioText "tree"/);
  });

  it("a listen item has the sound in at least one choice", () => {
    const d = validDrill();
    d.exercises[8] = listenEx(1, "tree", ["tree", "free"], 0);
    expect(messages(checkPhonemeDrillPairs(ctxOf([drillFile(d)])))).toMatch(/no choice has \/θ\//);
  });

  it("'which word has /θ/': the answer has it and no other choice does", () => {
    const has = { question: { en: "Which word has the sound /θ/?", th: "คำไหนมีเสียง /θ/" } };
    const d = validDrill();
    d.exercises[8] = listenEx(1, "This is my mouth.", ["This", "mouth", "my"], 0, has);
    d.exercises[9] = listenEx(2, "Think of three.", ["Think", "three"], 1, has);
    const out = checkPhonemeDrillPairs(ctxOf([drillFile(d)]));
    expect(out.map((p) => p.id)).toEqual(["pth-listen-01", "pth-listen-02"]);
    expect(out[0].message).toMatch(/answer "This".*no \/θ\//);
    expect(out[1].message).toMatch(/"Think".*also has \/θ\//);
  });
});

describe("phoneme-drill: no repeats", () => {
  it("no word pair twice in a file (either order), no audio twice, no repeat text twice", () => {
    const d = validDrill();
    d.exercises[1] = pairEx(2, "tree", "three");
    d.exercises[9] = listenEx(2, d.exercises[8].type === "listen_choose" ? d.exercises[8].audioText : "", ["three", "tree"], 1);
    d.exercises[17] = sayEx(2, "Three");
    const out = checkPhonemeDrillCopies(ctxOf([drillFile(d)]));
    expect(out.map((p) => p.id)).toEqual(["pth-pair-02", "pth-listen-02", "pth-say-02"]);
  });

  it("no item identical to a lesson or checkpoint exercise (instruction, id, tags and difficulty aside)", () => {
    const lessonPair: Exercise = { id: exId(1, "pron", 2), type: "minimal_pair", instruction: { th: "อีกแบบ" }, pairs: [{ a: "three", b: "tree", answer: "a" }] };
    const out = checkPhonemeDrillCopies(ctxOf([drillFile(validDrill())], [intro, lessonPair]));
    expect(out.map((p) => p.id)).toEqual(["pth-pair-01"]);
    expect(out[0].message).toContain("d001-pron-02");
  });
});

describe("phoneme-drill: the lesson sound checks run on drill files too (pronunciation, phoneme-tags, word-blocklist)", () => {
  it("reports a heteronym, a repeat whose ipa lacks the sound and a blocked word, on the drill file", () => {
    const d = validDrill();
    d.exercises[0] = pairEx(1, "live", "thin");
    d.exercises[16] = sayEx(1, "my cat", { ipa: "/maɪ kæt/" } as Partial<PhonemeDrillExercise>);
    d.exercises[17] = sayEx(2, "hell");
    const out = checkPhonemeDrillShared(ctxOf([drillFile(d)]));
    expect(out.every((p) => p.file === "content/drills/phoneme-th.json")).toBe(true);
    expect(out.map((p) => [p.rule, p.id])).toEqual(expect.arrayContaining([["pronunciation", "pth-pair-01"], ["phoneme-tags", "pth-say-01"], ["word-blocklist", "pth-say-02"]]));
  });
  it("never reports bank or lesson problems a second time", () => {
    const bad = { ...w("hell", "/hel/") };
    const ctx = ctxOf([drillFile(validDrill())], [intro], [...BANK, bad]);
    expect(checkPhonemeDrillShared(ctx)).toEqual([]);
  });
});

describe("phoneme-drill: every word the sound checks read is one known word", () => {
  it("a pair word of two words, or with punctuation or a hyphen, is an error even when each part is known", () => {
    const d = validDrill();
    d.exercises[0] = pairEx(1, "thin tin", "tin");
    d.exercises[1] = pairEx(2, "three!", "tree");
    d.exercises[2] = pairEx(3, "thin-thick", "sick");
    const out = checkPhonemeDrillWords(ctxOf([drillFile(d)]));
    expect(out.map((p) => p.id)).toEqual(["pth-pair-01", "pth-pair-02", "pth-pair-03"]);
    expect(out[0].message).toMatch(/one word/);
  });

  it("a listen choice is one word (a clitic like father's is fine)", () => {
    const d = validDrill();
    d.exercises[8] = listenEx(1, "My mouth.", ["my mouth", "this"], 0);
    d.exercises[9] = listenEx(2, "My brother's mouth.", ["brother's", "mouth"], 1);
    const out = checkPhonemeDrillWords(ctxOf([drillFile(d)]));
    expect(out.map((p) => p.id)).toEqual(["pth-listen-01"]);
    expect(out[0].message).toMatch(/"my mouth" must be one word/);
  });
});

describe("phoneme-drill: glossary words and the bank's forms", () => {
  it("a past form with no IPA in the bank (thought, a form of think) may be in the glossary; one that is a bank or bonus headword may not", () => {
    const d: PhonemeDrill = { ...validDrill(), glossary: { thought: { ipa: { us: "/θɔːt/", uk: "/θɔːt/" }, th: "คิด (รูปอดีตของ think)" } } };
    d.exercises[0] = pairEx(1, "thought", "taught", { pairs: [{ a: "thought", b: "taught", answer: "a" }] } as Partial<PhonemeDrillExercise>);
    const think = w("think", "/θɪŋk/", "/θɪŋk/", { forms: { past: "thought" } });
    const bank = [...BANK.filter((x) => x.word !== "think"), think, w("taught", "/tɔːt/")];
    expect(messages(checkPhonemeDrillWords(ctxOf([drillFile(d)], [intro], bank)))).toBe("");
    const withHeadword = [...bank, w("thought", "/θɔːt/")];
    expect(messages(checkPhonemeDrillWords(ctxOf([drillFile(d)], [intro], withHeadword)))).toMatch(/glossary "thought".*vocab entry/);
  });
});

describe("phoneme-drill: homographs", () => {
  it("the US and the UK check must pass on the SAME pair of entries", () => {
    const bank = [...BANK, w("tha", "/θæ/", "/zæ/"), w("tha", "/zæ/", "/θæ/", { id: "v-tha-noun", pos: "noun" }), w("ta", "/tæ/")];
    const d = validDrill();
    d.exercises[0] = pairEx(1, "tha", "ta");
    expect(checkPhonemeDrillPairs(ctxOf([drillFile(d)], [intro], bank)).map((p) => p.id)).toEqual(["pth-pair-01"]);
  });
});

describe("phoneme-drill: answer balance (so 'always pick the th word' does not pass a retest)", () => {
  it("between 35% and 65% of all pair answers are the word with the sound", () => {
    const d = validDrill();
    d.exercises = d.exercises.map((e) => (e.type === "minimal_pair" ? { ...e, pairs: e.pairs.map((p) => ({ ...p, answer: "a" as const })) } : e));
    const out = checkPhonemeDrillBalance(ctxOf([drillFile(d)]));
    expect(out).toHaveLength(1);
    expect(out[0].message).toMatch(/8 of 8.*35%.*65%/);
  });

  it("an item with two or more pairs has answers on both sides and on both letters", () => {
    const d = validDrill();
    d.exercises[0] = pairEx(1, "three", "tree", { pairs: [{ a: "three", b: "tree", answer: "a" }, { a: "path", b: "pass", answer: "a" }] } as Partial<PhonemeDrillExercise>);
    d.exercises[2] = pairEx(3, "tree", "three", { pairs: [{ a: "tree", b: "three", answer: "a" }, { a: "thin", b: "tin", answer: "b" }] } as Partial<PhonemeDrillExercise>);
    const out = checkPhonemeDrillBalance(ctxOf([drillFile(d)]));
    expect(out.map((p) => p.id)).toEqual(["pth-pair-01", "pth-pair-03"]);
    expect(out[0].message).toMatch(/word with \/θ\//);
    expect(out[1].message).toMatch(/without \/θ\//);
  });

  it("with 4+ listen items, no answer position holds more than 50% of the answers (the player does not shuffle choices)", () => {
    const d = validDrill();
    d.exercises = d.exercises.map((e) => (e.type === "listen_choose" ? { ...e, choices: [e.audioText, ...e.choices.filter((c) => c !== e.audioText)], answer: 0 } : e));
    expect(messages(checkPhonemeDrillBalance(ctxOf([drillFile(d)])))).toMatch(/answer index 0.*8 of 8.*50%/);
  });

  it("with 4+ 'which word do you hear' items, between 35% and 65% of their answers are the word with the sound", () => {
    const d = validDrill();
    d.exercises = d.exercises.map((e, i) =>
      e.type === "listen_choose" ? { ...e, audioText: PAIRS[i - 8][0], choices: i % 2 ? [PAIRS[i - 8][1], PAIRS[i - 8][0]] : [...PAIRS[i - 8]], answer: i % 2 ? 1 : 0 } : e,
    );
    expect(messages(checkPhonemeDrillBalance(ctxOf([drillFile(d)])))).toMatch(/8 of 8 "which word do you hear"/);
  });

  it("the balanced fixture passes", () => {
    expect(checkPhonemeDrillBalance(ctxOf([drillFile(validDrill())]))).toEqual([]);
  });
});
