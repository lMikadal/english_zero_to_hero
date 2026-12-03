// @vitest-environment node
import { describe, expect, it } from "vitest";
import { MAX_ROLEPLAY_REPLY_CHARS } from "@/lib/answers/roleplay";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkGrammarNotYet } from "./grammar-not-yet";
import { checkRoleplay, ROLEPLAY_TURNS_FROM_DAY } from "./roleplay";
import { checkTaughtWords } from "./taught-words";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem, type WordSpec } from "./test-support";

type Turn = { partner: { en: string; th?: string }; sample: { en: string; th: string }; hint?: { th: string } };
const T1: Turn = { partner: { en: "We visit my friend.", th: "เราไปเยี่ยมเพื่อนของฉัน" }, sample: { en: "My friend is old.", th: "เพื่อนของฉันแก่" }, hint: { th: "บอกว่าเพื่อนเป็นอย่างไร" } };
const T2: Turn = { partner: { en: "My old friend visits we." }, sample: { en: "We visit my old friend.", th: "เราไปเยี่ยมเพื่อนเก่า" } };
const T3: Turn = { partner: { en: "Is my friend old?" }, sample: { en: "My friend is old.", th: "เพื่อนของฉันแก่" } };
const item = (day: number, turns?: Turn[], n = 1): Exercise => ({
  id: exId(day, "speak", n), type: "roleplay", instruction, scenario: { en: "We visit my friend.", th: "เราไปเยี่ยมเพื่อน" }, aiRole: "an old friend",
  goals: [{ en: "Visit my friend", th: "ไปเยี่ยมเพื่อน" }], ...(turns ? { turns } : {}),
});
const WORDS: WordSpec[] = [
  { id: "v-visit", pos: "verb" }, { id: "v-friend" }, { id: "v-my", pos: "determiner" }, { id: "v-we", pos: "pronoun" }, { id: "v-old", pos: "adjective" },
  { id: "v-be", word: "be", pos: "verb", forms: { present: "am / is / are" } },
];
const ctx = (day: number, exercises: Exercise[]) => buildContext(data([lessonFile(day, WORDS.map((w) => w.id), exercises)], [vocabFile(WORDS.map(vocabItem))]));
const run = (day: number, exercises: Exercise[]) => checkRoleplay(ctx(day, exercises));
const withTurn = (i: number, t: Turn) => [T1, T2, T3].map((x, k) => (k === i ? t : x));

describe("roleplay (the scripted turns of a roleplay item)", () => {
  it("is quiet for a dialogue whose samples answer the partner", () => {
    expect(run(173, [item(173, [T1, T2, T3])])).toEqual([]);
  });

  it("refuses a sample that only repeats the partner's line (case and punctuation aside): it shows the learner nothing to say", () => {
    const out = run(173, [item(173, withTurn(1, { partner: { en: "We visit my old friend." }, sample: { en: "we visit my old friend!", th: "เราไปเยี่ยมเพื่อนเก่า" } }))]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "roleplay", file: "content/lessons/day-173.json", id: "d173-speak-01" });
    expect(out[0].severity).toBeUndefined();
    expect(out[0].message).toContain("turns[1]");
  });

  it(`refuses a sample longer than a typed reply may be (${MAX_ROLEPLAY_REPLY_CHARS} characters): the learner could not type it`, () => {
    const long = `My friend is ${"old ".repeat(60)}old.`;
    const out = run(173, [item(173, withTurn(2, { partner: T3.partner, sample: { en: long, th: "เพื่อนของฉันแก่" } }))]);
    expect(out).toHaveLength(1);
    expect(out[0].message).toContain("turns[2]");
    expect(out[0].message).toContain(String(MAX_ROLEPLAY_REPLY_CHARS));
  });

  it(`warns (does not fail) when a roleplay from day ${ROLEPLAY_TURNS_FROM_DAY} on has no turns: the learner sees "ยังไม่รองรับ"`, () => {
    const out = run(173, [item(173)]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "roleplay", severity: "warning", id: "d173-speak-01" });
    expect(out[0].message).toContain("turns");
    expect(ROLEPLAY_TURNS_FROM_DAY).toBe(151);
  });

  it("an earlier roleplay without turns is left alone", () => {
    expect(run(40, [item(40)])).toEqual([]);
  });

  it("warns about the second roleplay of a lesson (a conversation takes minutes; one per lesson)", () => {
    const out = run(173, [item(173, [T1, T2, T3]), item(173, [T1, T2, T3], 2)]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "roleplay", severity: "warning", id: "d173-speak-02" });
  });
});

describe("the turns are learner-visible text: the text rules read the partner's line, the sample and the hint", () => {
  const messages = (exercises: Exercise[]) => checkTaughtWords(ctx(173, exercises)).map((p) => `${p.id} ${p.message}`).join("\n");
  it("is quiet when every word is taught", () => {
    expect(checkTaughtWords(ctx(173, [item(173, [T1, T2, T3])]))).toEqual([]);
  });
  it("taught-words flags an untaught word in a partner line, even one that has a Thai translation", () => {
    expect(messages([item(173, withTurn(0, { ...T1, partner: { en: "We visit my grandmother.", th: "เราไปเยี่ยมคุณยาย" } }))])).toMatch(/d173-speak-01.*grandmother/);
  });
  it("taught-words flags an untaught word in a sample", () => {
    expect(messages([item(173, withTurn(1, { ...T2, sample: { en: "We visit my uncle.", th: "เราไปเยี่ยมลุง" } }))])).toMatch(/d173-speak-01.*uncle/);
  });
  it("taught-words flags an untaught English word inside a Thai hint", () => {
    expect(messages([item(173, withTurn(0, { ...T1, hint: { th: "ใช้คำว่า grandfather" } }))])).toMatch(/d173-speak-01.*grandfather/);
  });
  it("the grammar gates read a sample and a partner line like any other model text: \"has\" before day 29 is flagged", () => {
    const has = (t: Turn[]) => checkGrammarNotYet(ctx(20, [item(20, t)])).some((p) => p.id === "d020-speak-01" && /\bhas\b/.test(p.message));
    expect(has(withTurn(1, { ...T2, sample: { en: "My friend has visited we.", th: "เพื่อนมาเยี่ยมเรา" } }))).toBe(true);
    expect(has(withTurn(1, { ...T2, partner: { en: "My friend has visited we." } }))).toBe(true);
    expect(has([T1, T2, T3])).toBe(false);
  });
});

describe("roleplay-presumes (warning): a partner line from turn 2 on that opens by judging the learner's answer", () => {
  const p = (en: string): Turn => ({ partner: { en }, sample: { en: "My friend is old.", th: "เพื่อนของฉันแก่" } });
  const tags = (ps: { rule?: string; severity?: string }[]) => ps.map((x) => `${x.rule}:${x.severity ?? "error"}`);
  it("warns for Great / Good / That is fun / Wonderful / I love it / Wow at the start of turn 2 or later", () => {
    for (const en of ["Great! Is my friend old?", "Good. Is my friend old?", "That is fun. Is my friend old?", "Wonderful! Is my friend old?", "I love it! Is my friend old?", "Wow, is my friend old?", "That's great. Is my friend old?"]) expect(tags(run(173, [item(173, withTurn(1, p(en)))])), en).toEqual(["roleplay-presumes:warning"]);
  });
  it("is quiet for Nice, I see, Thank you, a question, and the first turn", () => {
    for (const en of ["Nice! Is my friend old?", "I see. Is my friend old?", "Thank you. Is my friend old?", "Is my friend old?"]) expect(run(173, [item(173, withTurn(1, p(en)))]), en).toEqual([]);
    expect(run(173, [item(173, withTurn(0, p("Great! We visit my friend.")))])).toEqual([]);
  });
});

describe("roleplay-presumes (warning): a partner line from turn 2 on that repeats a name or place only the learner's sample brought in", () => {
  const t = (partner: string, sample: string): Turn => ({ partner: { en: partner }, sample: { en: sample, th: "ตัวอย่าง" } });
  const tags = (ps: { rule?: string; severity?: string; message: string }[]) => ps.map((x) => `${x.rule}:${x.severity ?? "error"}`);
  it("warns when the partner names a place that first came from an earlier sample (d256: Chiang Mai)", () => {
    const turns = [t("Where would you like to go?", "I would like a ticket to Chiang Mai, please."), t("When do you want to travel?", "Tomorrow morning, please."), t("The train to Chiang Mai leaves at eight.", "Thank you.")];
    const out = run(256, [item(256, turns)]);
    expect(tags(out)).toEqual(["roleplay-presumes:warning"]);
    expect(out[0].message).toContain("Chiang Mai");
  });
  it("is quiet when the name is in the scenario or an earlier partner line, for I and sentence-initial words, and in the first turn", () => {
    expect(run(256, [item(256, [t("Do you know Ann?", "Yes, Ann is my friend."), t("Ann is nice. Is she old?", "No, she is young."), t("Thank you.", "You are welcome.")])])).toEqual([]);
    expect(run(256, [item(256, [t("Where do you live?", "I live in Bangkok."), t("I see. Do you like it?", "Yes. I love it."), t("Thank you.", "You are welcome.")])])).toEqual([]);
    const scen = { ...item(256, [t("Hello.", "Hello, I want to go to Chiang Mai."), t("The train to Chiang Mai is full.", "Oh."), t("Sorry.", "Thank you.")]), scenario: { en: "Buy a ticket to Chiang Mai.", th: "ซื้อตั๋วไปเชียงใหม่" } } as Exercise;
    expect(run(256, [scen])).toEqual([]);
  });
});

