// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkPatternForms } from "./pattern-forms";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const vb = (word: string, pattern?: string) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms: pattern ? { pattern } : undefined });
const nn = (word: string, countability?: string) => vocabItem({ id: `v-${word}`, word, pos: "noun", ...(countability ? { countability } : {}) } as never);
const bank = [vb("swim"), vb("cook"), vb("go"), vb("enjoy", "ing"), vb("finish", "ing"), vb("stop", "ing"), vb("want", "to"), vb("decide", "to"), vb("like", "both"), nn("water", "uncountable"), nn("money", "uncountable"), nn("friend"), nn("cat")];
const say = (text: string, day = 183): Exercise => ({ id: exId(day, "speak"), type: "repeat_after_me", instruction, text });
const run = (text: string) => checkPatternForms(buildContext(data([lessonFile(183, [], [say(text)])], [vocabFile(bank)])));
const rules = (t: string) => run(t).map((p) => `${p.rule}:${p.severity ?? "error"}`);
const fired = (t: string, rule: string) => rules(t).some((r) => r.startsWith(rule));

describe("pattern-forms: past continuous, used to, verb patterns, a few / a little, because / so", () => {
  it("past-continuous-form: was / were agreement", () => {
    for (const t of ["I were cooking.", "They was swimming.", "We was cooking when Leo came.", "She were swimming."]) expect(fired(t, "past-continuous-form"), t).toBe(true);
    for (const t of ["I was cooking.", "They were swimming.", "You were cooking.", "He was swimming when Ann came.", "Were you cooking?"]) expect(fired(t, "past-continuous-form"), t).toBe(false);
  });
  it("used-to-form: use to without did, didn't used to, used to + -ing, a finished count, be used to", () => {
    for (const t of ["I use to play football.", "I didn't used to cook.", "Did you used to swim?", "I used to play football three times."]) expect(fired(t, "used-to-form"), t).toBe(true);
    // be / get used to + -ing is taught on day 338 (a grammar-not-yet gate before it); used to + -ing is the rule "used-to-ing" (used-to-form.ts) since week 49
    for (const t of ["I am used to cooking.", "She was used to swimming.", "She is getting used to driving.", "I'm not really used to cooking.", "I used to going home."]) expect(fired(t, "used-to-form"), t).toBe(false);
    for (const t of ["I used to play football.", "I didn't use to cook.", "Did you use to swim?", "I use the lamp to read.", "I used to play football every day.", "We used to go there every summer."]) expect(fired(t, "used-to-form"), t).toBe(false);
  });
  it("used-to-form: a count followed by a / an / every / per is the frequency of a habit, not a finished count (PR #91 review)", () => {
    for (const t of ["Ray used to swim twice a week.", "I used to go there three times a year.", "We used to call Mali once every month.", "Dan used to run twice per week.", "She used to cook once an hour."]) expect(fired(t, "used-to-form"), t).toBe(false);
    for (const t of ["I used to go there twice.", "Ray used to swim twice.", "I used to play football three times.", "He used to visit Japan once.", "I used to go there twice and now I stay at home."]) expect(fired(t, "used-to-form"), t).toBe(true);
  });
  it("used-to-form: 'What do you use to clean it?' is use + to (purpose), not the habit (PR #91 review)", () => {
    for (const t of ["What do you use to clean it?", "What does she use to cook rice?", "Which pan do you use to cook?"]) expect(fired(t, "used-to-form"), t).toBe(false);
    for (const t of ["I use to play football.", "What you use to do?", "They use to swim every day."]) expect(fired(t, "used-to-form"), t).toBe(true);
  });
  it("used-to-form: didn't used to is fine as an extra accepted answer", () => {
    const ex = { id: exId(177, "write", 3), type: "translate_th_en", instruction, th: "ก", accept: ["I didn't use to cook", "I didn't used to cook"] } as Exercise;
    expect(checkPatternForms(buildContext(data([lessonFile(177, [], [ex])], [vocabFile(bank)])))).toEqual([]);
  });
  it("gerund-infinitive-form: a verb that takes -ing with to, a verb that takes to with -ing; stop to is a warning", () => {
    for (const t of ["I enjoy to swim.", "She finished to cook.", "I want swimming.", "He decided going home.", "They want cooking."]) expect(rules(t), t).toContain("gerund-infinitive-form:error");
    expect(rules("We stopped to swim.")).toContain("gerund-infinitive-form:warning");
    for (const t of ["I enjoy swimming.", "She finished cooking.", "I want to swim.", "He decided to go home.", "I like swimming.", "I like to swim.", "I want water.", "Stop swimming."]) expect(fired(t, "gerund-infinitive-form"), t).toBe(false);
  });
  it("gerund-infinitive-form: suggest + pronoun + to is an error; keep to the left is not a verb pattern (PR #91 review)", () => {
    const more = [...bank, vb("suggest", "ing"), vb("keep", "ing")];
    const r = (t: string) => checkPatternForms(buildContext(data([lessonFile(183, [], [say(t)])], [vocabFile(more)]))).map((p) => `${p.rule}:${p.severity ?? "error"}`);
    for (const t of ["He suggested me to go home.", "I suggest you to walk.", "Dan suggests him to go early.", "She suggested us to wait."]) expect(r(t), t).toContain("gerund-infinitive-form:error");
    for (const t of ["Keep to the left.", "Keep to your right.", "I suggest going home.", "Dan suggested it to Leo.", "Keep walking."]) expect(r(t), t).toEqual([]);
    expect(r("Keep to walk."), "keep + to + verb").toContain("gerund-infinitive-form:error");
  });
  it("few-little-form: a few + uncountable, a little + plural, a bare few / little before a noun is a warning", () => {
    for (const t of ["I have a few money.", "I have a few water.", "I have a little friends.", "I have a little cats."]) expect(rules(t), t).toContain("few-little-form:error");
    for (const t of ["I have few friends.", "I have little money."]) expect(rules(t), t).toContain("few-little-form:warning");
    for (const t of ["I have a few friends.", "I have a little water.", "I have a little money.", "I am a little tired.", "It is a little cat.", "A few cats are here."]) expect(fired(t, "few-little-form"), t).toBe(false);
  });
  it("because-so-form: Because ..., so ... in one sentence, and because of + a clause", () => {
    for (const t of ["Because I was tired, so I slept.", "Because it rained, so we stayed home.", "We stayed home because of it rained.", "I slept because of I was tired."]) expect(fired(t, "because-so-form"), t).toBe(true);
    for (const t of ["Because I was tired, I slept.", "I was tired, so I slept.", "I slept because I was tired.", "We stayed home because of the rain.", "I was late because the bus was slow, so I ran."]) expect(fired(t, "because-so-form"), t).toBe(false);
  });
});

describe("past-continuous-form and the unreal were", () => {
  it("'If I were king' is not a wrong past continuous (king is not a verb-ing)", async () => {
    const { checkPatternForms } = await import("./pattern-forms");
    const { buildContext } = await import("./context");
    const { data, exId, instruction, lessonFile, vocabFile, vocabItem } = await import("./test-support");
    const run = (text: string) => checkPatternForms(buildContext(data([lessonFile(207, [], [{ id: exId(207, "speak"), type: "repeat_after_me", instruction, text }])], [vocabFile([vocabItem({ id: "v-cook", word: "cook", pos: "verb" })])]))).map((p) => p.rule);
    expect(run("If I were king, I would live in a castle.")).toEqual([]);
    expect(run("I were cooking.")).toContain("past-continuous-form");
  });
});

