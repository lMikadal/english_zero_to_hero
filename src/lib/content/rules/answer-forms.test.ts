// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkAnswerForms } from "./answer-forms";
import { matchesAny } from "@/lib/answers/normalize";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const translate = (accept: string[], strict?: boolean): Exercise => ({ id: exId(1, "write"), type: "translate_th_en", instruction, th: "ก", accept, ...(strict === undefined ? {} : { strict }) });
const dictation = (audioText: string, accept?: string[], strict?: boolean): Exercise => ({ id: exId(1, "listen"), type: "dictation", instruction, audioText, ...(accept ? { accept } : {}), ...(strict === undefined ? {} : { strict }) });
const blank = (answer: string, strict?: boolean): Exercise => ({ id: exId(1, "write", 2), type: "fill_blank", instruction, text: "I am ___", answer: [answer], ...(strict === undefined ? {} : { strict }) });
const items = [vocabItem({ id: "v-meet", word: "meet", pos: "verb", forms: { past: "met", pastParticiple: "met" } })];
const check = (ex: Exercise) => checkAnswerForms(buildContext(data([lessonFile(1, [], [ex])], [vocabFile(items)])));
const messages = (ex: Exercise) => check(ex).map((p) => p.message).join("\n");

describe("answer-forms: contractions", () => {
  it("passes plain answers and foldable contractions", () => {
    expect(check(translate(["He's a doctor", "I'm Ann", "Don't sit"]))).toEqual([]);
    expect(check(dictation("He is ten"))).toEqual([]);
    expect(check(translate(["I'd like tea", "I'd love tea"]))).toEqual([]);
  });
  it("flags 's before an -ed word unless the full form is also accepted, or strict", () => {
    const out = check(translate(["He's tired"]));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "answer-forms", file: "content/lessons/day-001.json", id: "d001-write-01" });
    expect(out[0].message).toContain("ambiguous");
    expect(out[0].message).toContain("X has");
    expect(out[0].message).toContain("X is");
    expect(out[0].message).not.toContain("he is tired"); // never print a concrete sentence that may be ungrammatical
    expect(out[0].message).toContain("strict");
    expect(check(translate(["He's tired", "He is tired"]))).toEqual([]);
    expect(check(translate(["He's tired"], true))).toEqual([]);
  });
  it("flags 's before a participle from the bank's forms (met)", () => {
    expect(check(translate(["She's met Ann"]))).toHaveLength(1);
  });
  it("flags the full form too, because it would not match the contraction", () => {
    const out = check(translate(["It is tired"]));
    expect(out).toHaveLength(1);
    expect(out[0].message).toContain("it's");
    expect(check(translate(["It is tired", "It's tired"]))).toEqual([]);
  });
  it("flags a contraction that is not in the table", () => {
    expect(messages(translate(["I'd go home"]))).toContain("I'd");
    expect(check(translate(["I'd go home"], true))).toEqual([]);
  });
  it("lets possessive 's of ordinary words and o'clock through", () => {
    expect(check(translate(["It is my friend's pen", "It is five o'clock"]))).toEqual([]);
  });
  it("flags Name's unless the full form is also accepted", () => {
    expect(check(translate(["Sam's from Japan"]))).toHaveLength(1);
    expect(check(translate(["Sam's from Japan", "Sam is from Japan"]))).toEqual([]);
    expect(messages(translate(["Sam's pen"]))).toContain("possessive");
  });
});

describe("answer-forms: reverse directions that grading does not fold", () => {
  it("X has + participle needs the 's form (He has finished -> He's finished)", () => {
    const out = check(translate(["She has finished"]));
    expect(out).toHaveLength(1);
    expect(out[0].message).toContain("she's finished");
    expect(check(translate(["She has finished", "She's finished"]))).toEqual([]);
    expect(check(translate(["She has finished"], true))).toEqual([]);
  });
  it("stays quiet where grading folds: has been/got, would like/love, is + non-participle", () => {
    expect(check(translate(["He has been here", "She has got a cat", "I would like tea", "I would love tea", "He is ten"]))).toEqual([]);
  });
  it("would after a pronoun needs the 'd form", () => {
    expect(check(translate(["I would go"]))).toHaveLength(1);
    expect(check(translate(["I would go", "I'd go"]))).toEqual([]);
  });
  it("Name is ... needs Name's ...", () => {
    const out = check(translate(["Sam is happy"]));
    expect(out).toHaveLength(1);
    expect(out[0].message).toContain("sam's happy");
    expect(check(translate(["Sam is happy", "Sam's happy"]))).toEqual([]);
  });
});

describe("answer-forms: possessive or contraction", () => {
  const bank = [
    vocabItem({ id: "v-pen", word: "pen", pos: "noun" }), vocabItem({ id: "v-cat", word: "cat", pos: "noun" }),
    vocabItem({ id: "v-big", word: "big", pos: "adjective" }), vocabItem({ id: "v-happy", word: "happy", pos: "adjective" }),
  ];
  const run = (ex: Exercise) => checkAnswerForms(buildContext(data([lessonFile(1, [], [ex])], [vocabFile(bank)])));
  it("Name's + noun (or adjective + noun) from the bank is a possessive: no error", () => {
    expect(run(translate(["It is Ann's pen"]))).toEqual([]);
    expect(run(translate(["It is Ann's big cat"]))).toEqual([]);
  });
  it("Name's + a/the/from/not/adjective alone is a contraction: demands the full form", () => {
    for (const t of ["Ann's from Japan", "Ann's a doctor", "Ann's in the park", "Ann's not here", "Ann's happy", "Ann's big"]) expect(run(translate([t])), t).toHaveLength(1);
  });
  it("a plural possessive (students') is not an unknown contraction", () => {
    expect(run(translate(["These are the students' pens"]))).toEqual([]);
  });
});

describe("answer-forms: numbers", () => {
  it("passes digits and words up to 100, and 21-99", () => {
    expect(check(dictation("Six, seven", ["6,7", "6, 7, 8, 9, 10"]))).toEqual([]); // commas that separate a list are punctuation
    expect(check(translate(["I am 20", "I am twenty-one", "It is 100 baht", "It is a hundred baht"]))).toEqual([]);
  });
  it.each([
    ["I am 101", "101"],
    ["It is 1,000 baht", "1,000"],
    ["It is 3:30", "3:30"],
    ["It is 2.5 baht", "2.5"],
    ["I have 05 pens", "05"],
    ["I have 0 pens", "0"],
    ["I have zero pens", "zero"],
    ["It is two hundred baht", "hundred"],
  ])("flags %s", (text, token) => {
    const out = check(translate([text]));
    expect(out).toHaveLength(1);
    expect(out[0].message).toContain(token);
    expect(check(translate([text], true))).toEqual([]);
  });
  it("flags an ordinal unless both spellings are accepted", () => {
    expect(check(translate(["It is the first"]))).toHaveLength(1);
    expect(check(translate(["It is the 1st"]))).toHaveLength(1);
    expect(check(translate(["It is the first", "It is the 1st"]))).toEqual([]);
  });
  it("ordinals beyond twentieth are covered", () => {
    expect(check(translate(["It is the 21st"]))).toHaveLength(1);
    expect(check(translate(["It is the twenty-first", "It is the 21st"]))).toEqual([]);
    expect(check(translate(["It is the thirtieth"]))).toHaveLength(1);
    expect(check(translate(["It is the thirtieth", "It is the 30th"]))).toEqual([]);
    expect(check(translate(["It is the twenty first", "It is the 21st"]))).toEqual([]);
    expect(check(translate(["It is the 101st"]))).toHaveLength(1);
  });
  it("accepts both zero spellings when both are listed", () => {
    expect(check(translate(["I have zero pens", "I have 0 pens"]))).toEqual([]);
  });
});

describe("answer-forms: fill_blank must decide", () => {
  it.each(["ten", "10", "21", "twenty-one", "I'm", "isn't", "cannot", "do not", "hundred"])("answer %s needs strict", (a) => {
    const out = check(blank(a));
    expect(out).toHaveLength(1);
    expect(out[0].message).toContain("strict");
    expect(check(blank(a, true))).toEqual([]);
    expect(check(blank(a, false))).toEqual([]);
  });
  it("leaves ordinary answers alone", () => expect(check(blank("Ann"))).toEqual([]));
});

describe("answer-forms: Name + participle converges (no ping-pong, never prints a wrong sentence)", () => {
  const WRONG = /\b(tom|ann|sam|mai|he|she|it|that|who) is (come|gone|had|sat|bought|finished|tired|used|died|eaten|never been|already)\b/i;
  it("Tom's come home: neutral message, and listing 'Tom has come home' clears it", () => {
    const out = check(translate(["Tom's come home"]));
    expect(out).toHaveLength(1);
    expect(out[0].message).not.toMatch(WRONG);
    expect(out[0].message).toContain("X has");
    expect(check(translate(["Tom's come home", "Tom has come home"]))).toEqual([]);
  });
  it("Ann has come home demands Ann's come home, and then both together are quiet", () => {
    const out = check(translate(["Ann has come home"]));
    expect(out).toHaveLength(1);
    expect(out[0].message).not.toMatch(WRONG);
    expect(check(translate(["Ann has come home", "Ann's come home"]))).toEqual([]);
  });
  it("a name before a perfect-only participle is folded by grading: Leo has won / Nan has flown need no 's accept, Ann has visited still does", () => {
    expect(check(translate(["Leo has won a prize"]))).toEqual([]);
    expect(check(translate(["Nan has flown to Chiang Mai"]))).toEqual([]);
    expect(check(translate(["Nan has been to Chiang Mai"]))).toEqual([]);
    expect(check(translate(["Ann has visited Mali"]))).toHaveLength(1);
  });
  it("no message of any firing in a table contains '<name or pronoun> is <participle>'", () => {
    const sentences = ["Tom's come home", "Sam's finished", "He's tired", "It's gone", "She has finished", "Ann has eaten", "He's never been here", "She's just arrived", "What's he done", "He's used my pen"];
    for (const s of sentences) for (const p of check(translate([s]))) expect(p.message, s).not.toMatch(WRONG);
  });
});

describe("answer-forms: 's after a word between (adverb) and short -ed words", () => {
  it("demands both forms when grading does not fold", () => {
    for (const t of ["He's never been to Japan", "She's just finished", "What's he done", "Where's she gone", "He's used my pen", "She's died", "It's crept away"]) {
      expect(check(translate([t])), t).toHaveLength(1);
    }
  });
  it("is quiet once a full form is listed", () => {
    expect(check(translate(["He's never been to Japan", "He has never been to Japan"]))).toEqual([]);
    expect(check(translate(["He's used my pen", "He has used my pen"]))).toEqual([]);
  });
  it("has + (adverb) + participle demands the 's form, even for short -ed words", () => {
    expect(check(translate(["He has never been to Japan"]))).toHaveLength(1);
    expect(check(translate(["She has just finished"]))).toHaveLength(1);
    expect(check(translate(["He has used my pen"]))).toHaveLength(1);
  });
});

describe("answer-forms: possessive heuristic, round 3", () => {
  const bank = [
    vocabItem({ id: "v-home", word: "home", pos: "noun" }), vocabItem({ id: "v-bag", word: "bag", pos: "noun" }),
    vocabItem({ id: "v-big", word: "big", pos: "adjective" }), vocabItem({ id: "v-cold", word: "cold", pos: "adjective" }),
    vocabItem({ id: "v-back", word: "back", pos: "noun" }),
  ];
  const run = (ex: Exercise) => checkAnswerForms(buildContext(data([lessonFile(1, [], [ex])], [vocabFile(bank)])));
  it("words that are also adjectives or adverbs after Name's are contractions", () => {
    for (const t of ["Tom's home", "Ann's back", "Mai's cold", "Tom's out", "Ann's late", "Sam's here", "Sam's there", "Tom's in"]) expect(run(translate([t])), t).toHaveLength(1);
    expect(run(translate(["Tom's home", "Tom is home"]))).toEqual([]);
  });
  it("two adjectives and a noun is a possessive", () => {
    expect(run(translate(["It is Ann's big red bag"]))).toEqual([]);
  });
  it("a comparative before the noun and a chain of possessives are possessives too (PR 102, PR 105: Nan's older sister, Leo's cousin's girlfriend)", () => {
    const more = [...bank, vocabItem({ id: "v-old", word: "old", pos: "adjective", forms: { comparative: "older", superlative: "oldest" } }),
      vocabItem({ id: "v-sister", word: "sister", pos: "noun" }), vocabItem({ id: "v-cousin", word: "cousin", pos: "noun" }), vocabItem({ id: "v-girlfriend", word: "girlfriend", pos: "noun" })];
    const go = (ex: Exercise) => checkAnswerForms(buildContext(data([lessonFile(1, [], [ex])], [vocabFile(more)])));
    for (const t of ["Nan's older sister has twins", "Leo's cousin's girlfriend is a nurse", "Nan's oldest sister is a teacher"]) expect(go(translate([t])), t).toEqual([]);
    for (const t of ["Tom's older", "Ann's older than Leo"]) expect(go(translate([t])), t).toHaveLength(1);
  });
});

describe("answer-forms: common-noun 's before a/an/the or a preposition is a contraction", () => {
  it("demands the full form", () => {
    expect(check(translate(["My mother's a teacher"]))).toHaveLength(1);
    expect(check(translate(["My mother's a teacher", "My mother is a teacher"]))).toEqual([]);
    expect(check(translate(["The dog's in the park"]))).toHaveLength(1);
  });
  it("still lets a possessive through", () => {
    expect(check(translate(["It is my friend's pen"]))).toEqual([]);
  });
});

describe("answer-forms and grading never disagree: rule silent => grading accepts the other form", () => {
  const SENTENCES = [
    "He's a doctor", "He is a doctor", "She's not happy", "She is not happy", "It's the big door", "That's my pen", "What's your name", "Where is the bus",
    "He's in the park", "He is reading", "He's been to Japan", "He has been to Japan", "She's got a cat", "She has got a cat",
    "He's tired", "He is tired", "He's never been to Japan", "He has never been to Japan", "She's just finished", "She has finished",
    "What's he done", "He's used my pen", "He has used my pen", "He's never late", "He is never late",
    "She's very happy", "She is very happy", "It's not very big", "It is not very big", "He's very tired", "He is very tired", "He's very much done it",
    "Tom's come home", "Tom has come home", "Sam is happy", "Sam's happy", "My name is Ann", "My name's Ann", "I would go", "I'd go", "I'd like tea",
  ];
  const alt = (s: string): string[] => {
    const out: string[] = [];
    const m1 = /^(.*?\b)(he|she|it|that|what|where|who|how|there|here|name)'s (.*)$/i.exec(s);
    if (m1) out.push(`${m1[1]}${m1[2]} ${/^(been|got)\b/.test(m1[3]) ? "has" : "is"} ${m1[3]}`);
    const m2 = /^(.*?\b)(he|she|it|that|what|where|who|how|there|here|name|sam|tom|ann) (is|has) (.*)$/i.exec(s);
    if (m2) out.push(`${m2[1]}${m2[2]}'s ${m2[4]}`);
    return out;
  };
  it("for every sentence: if the rule is silent on [s], grading accepts each alternative form of s", () => {
    
    let silent = 0, firing = 0;
    for (const s of SENTENCES) {
      const quiet = check(translate([s])).length === 0;
      for (const a of alt(s)) {
        const accepted = matchesAny(a, [s]);
        if (quiet) { silent++; expect(accepted, `${s} -> ${a}`).toBe(true); }
        else { firing++; expect(accepted, `rule fired, so grading must reject ${s} -> ${a}`).toBe(false); }
      }
    }
    expect(silent).toBeGreaterThan(5);
    expect(firing).toBeGreaterThan(5);
  });
});

describe("answer-forms: 'very' is looked through like 'not' (never before a perfect participle)", () => {
  it("'She's very happy' / 'She is very happy' need no second form", () => {
    for (const t of ["She's very happy", "She is very happy", "It is not very big", "That's very good"]) expect(check(translate([t])), t).toEqual([]);
  });
  it("a participle after 'very' still demands both forms, exactly as after 'not'", () => {
    expect(check(translate(["He's very tired"]))).toHaveLength(1);
    expect(check(translate(["He's not tired"]))).toHaveLength(1);
    expect(check(translate(["He's very tired", "He is very tired"]))).toEqual([]);
  });
  it("really / so / too / quite stay unfolded, so the rule still asks for both forms", () => {
    for (const a of ["really", "so", "too", "quite"]) expect(check(translate([`She's ${a} happy`])), a).toHaveLength(1);
  });
});

describe("answer-forms: clause ends and pronoun-only remainders (round 4)", () => {
  it("'Yes, Tom is.', 'Yes, he is.', 'Yes, he has.', 'Yes, I would.' are silent", () => {
    for (const t of ["Yes, Tom is.", "Yes, he is.", "Yes, she has.", "Yes, I would.", "No, Sam is.", "Yes, it is. It is a pen."]) expect(check(translate([t])), t).toEqual([]);
  });
  it("a pronoun alone after 'is' needs no contraction ('Where is he?', 'What is it?')", () => {
    for (const t of ["Where is he?", "What is it? It is a pen.", "Where is she", "Who is he"]) expect(check(translate([t])), t).toEqual([]);
  });
  it("but a real sentence still demands it", () => {
    expect(check(translate(["Tom is never late"]))).toHaveLength(1);
  });
});

describe("answer-forms: possession written as 's (warning)", () => {
  const bank2 = [vocabItem({ id: "v-car", word: "car", pos: "noun" }), vocabItem({ id: "v-year", word: "year", pos: "noun" })];
  const run2 = (ex: Exercise) => checkAnswerForms(buildContext(data([lessonFile(1, [], [ex])], [vocabFile(bank2)])));
  it("He's two cars / She's no cars / He's a lot of cars warn", () => {
    for (const t of ["He's two cars", "She's no cars", "He's many cars", "He's a lot of cars"]) {
      const out = run2(translate([t]));
      expect(out.some((p) => p.severity === "warning" && p.message.includes('"has"')), t).toBe(true);
    }
  });
  it("does not warn for ages, plain numbers, or 'has'", () => {
    for (const t of ["He's ten", "He's two years old", "He has two cars", "He's a doctor"]) expect(run2(translate([t])).filter((p) => p.severity === "warning"), t).toEqual([]);
  });
});

describe("answer-forms: the past perfect and 'd (week 40): grading does not fold 'd (it may be had or would), so both spellings are listed", () => {
  it("pronoun + had + a participle needs the 'd form, and the 'd form needs the had form", () => {
    expect(messages(translate(["I had left"]))).toContain("i'd left");
    expect(messages(translate(["She had never seen it"]))).toContain("she'd never seen it");
    expect(messages(translate(["They had already gone home"]))).toContain("they'd already gone home");
    expect(messages(translate(["I had been there before"]))).toContain("i'd been there before");
    expect(check(translate(["I had left", "I'd left"]))).toEqual([]);
    expect(check(translate(["When we arrived, they had gone", "When we arrived, they'd gone"]))).toEqual([]);
    expect(messages(translate(["I'd left"]))).toContain("i had left");
    // "would" is not the full form of 'd before a participle: only "had" is
    expect(messages(translate(["I'd left", "I would left"]))).toContain("i had left");
    expect(check(translate(["I had left"], true))).toEqual([]);
  });
  it("had as a main verb, had to, a name or a noun before had, and 'd like / would are unchanged", () => {
    for (const t of ["We had lunch", "I had to go", "Dan had left", "The bus had left", "I had a cat", "I'd like tea", "He hadn't seen it"]) expect(check(translate([t])), t).toEqual([]);
    expect(check(translate(["I would go", "I'd go"]))).toEqual([]);
    // a participle spelled like its base may follow would: the old rule (would or had listed) still decides (checkpoint 210)
    expect(check(translate(["I'd not quit my job", "I would not quit my job"]))).toEqual([]);
  });
});

describe("answer-forms: the third conditional (weeks 45-46): 'd as had AND as would in one sentence, would've folded", () => {
  const FULL = "If I had known, I would have come";
  it("asks for each 'd spelling of had and of would, one at a time, until all four are listed", () => {
    const m = messages(translate([FULL]));
    expect(m).toContain("if i'd known i would have come");
    expect(m).toContain("if i had known i'd have come");
    expect(messages(translate(["If I'd known, I'd have come"]))).toContain("if i had known i'd have come");
    expect(messages(translate(["If I'd known, I'd have come"]))).toContain("if i'd known i would have come");
    expect(check(translate([FULL, "If I'd known, I would have come", "If I had known, I'd have come", "If I'd known, I'd have come"]))).toEqual([]);
    expect(check(translate(["I would have come if I had known", "I'd have come if I had known", "I would have come if I'd known", "I'd have come if I'd known"]))).toEqual([]);
  });
  it("would've, wouldn't have, hadn't are folded (no extra spelling is asked for them)", () => {
    expect(check(translate(["I would've come"]))).toEqual([]);
    expect(check(translate(["If Nan hadn't forgotten her phone, she wouldn't have missed the flight"]))).toEqual([]);
    expect(matchesAny("I would've come", ["I would have come"])).toBe(true);
  });
});

describe("answer-forms: a colon ends a clause like . ! ? , ; (review PR 123)", () => {
  it("reads It is + adjective before a colon as foldable: no request for It's", () => {
    expect(messages(dictation("It is easy: it must have been the cat."))).not.toContain("it's easy");
  });
});
