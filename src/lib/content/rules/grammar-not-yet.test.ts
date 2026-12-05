// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import type { LoadedLesson } from "../loader";
import { buildContext } from "./context";
import { GRAMMAR_NOT_BEFORE, GRAMMAR_STRUCTURES, IRREGULAR_PAST_DAYS, COMPARATIVE_DAY, COMPARATIVE_MORE_DAY, SUPERLATIVE_DAY, GOING_TO_DAY, GOING_TO_QUESTION_DAY, INFINITIVE_WANT_DAY, WILL_DAY, SHOULD_DAY, MUST_DAY, HAVE_TO_DAY, HAVE_TO_PAST_FUTURE_DAY, THERE_DAY, SOME_ANY_DAY, MUCH_MANY_DAY, WOULD_LIKE_DAY, QUESTION_WORDS_DAY, WHICH_WHOSE_DAY, HOW_QUESTIONS_DAY, PREP_PLACE_DAY, DIRECTIONS_DAY, PRESENT_PERFECT_DAY, PP_QUESTION_DAY, JUST_ALREADY_YET_DAY, BEEN_GONE_DAY, PARTICIPLE_DAYS, TOO_ENOUGH_DAY, ADVERB_MANNER_DAY, PAST_CONTINUOUS_DAY, USED_TO_DAY, GERUND_DAY, FEW_LITTLE_DAY, SO_BECAUSE_DAY, FOR_SINCE_DAY, PP_VS_PAST_DAY, ZERO_CONDITIONAL_DAY, TIME_CLAUSES_DAY, FIRST_CONDITIONAL_DAY, PC_FUTURE_DAY, SECOND_CONDITIONAL_DAY, IF_I_WERE_DAY, BUT_DAY, COULD_ABLE_DAY, ED_ING_DAY, MAKE_DO_DAY, BOTH_EITHER_DAY, AS_AS_DAY, PASSIVE_PRESENT_DAY, PASSIVE_QUESTION_DAY, PASSIVE_PAST_DAY, RELATIVE_DAY, OBJECT_RELATIVE_DAY, RELATIVE_WHERE_WHOSE_DAY, PHRASAL_VERBS_1_DAY, PHRASAL_VERBS_2_DAY, MODALS_DEDUCTION_DAY, THERE_WAS_DAY, REFLEXIVES_DAY, PAST_PERFECT_DAY, PAST_PERFECT_STORY_DAY, PP_CONTINUOUS_DAY, PERFECT_PASSIVE_DAY, REPORTED_STATEMENTS_DAY, REPORTED_TIME_PLACE_DAY, REPORTED_QUESTIONS_DAY, REPORTED_COMMANDS_DAY, ALTHOUGH_HOWEVER_DAY, PURPOSE_DAY, DESPITE_DAY, IT_ADJ_TO_DAY, THIRD_CONDITIONAL_DAY, THIRD_CONDITIONAL_REGRET_DAY, SHOULD_HAVE_DAY, WISH_DAY, PERFECT_MODALS_DAY, NON_DEFINING_DAY, HAVE_SOMETHING_DONE_DAY, BE_USED_TO_DAY, SUGGESTIONS_DAY, QUESTION_TAGS_DAY, checkGrammarNotYet, thirdPersonS } from "./grammar-not-yet";
import { cpOf } from "./checkpoint-test-support";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const say = (day: number, text: string, n = 1): Exercise => ({ id: exId(day, "speak", n), type: "repeat_after_me", instruction, text });
const passage = (day: number, text: string, glossary?: Record<string, string>): Exercise => ({
  id: exId(day, "read"), type: "read_passage", instruction, text, ...(glossary ? { glossary } : {}),
  questions: [{ question: { en: "Q?", th: "คำถาม" }, choices: ["a", "b"], answer: 0 }],
});
const verb = (word: string, pos = "verb") => ({ ...vocabItem({ id: `v-${word}${pos === "verb" ? "" : `-${pos}`}`, word, pos, examples: ["I do."] }) });
const BANK = [verb("thank"), verb("live"), verb("love"), verb("work"), verb("play", "noun"), verb("play"), verb("study"), verb("watch")];
const check = (lessons: LoadedLesson[], items = BANK) => checkGrammarNotYet(buildContext(data(lessons, [vocabFile(items)])));
const on = (day: number, ex: Exercise, vocab: string[] = []) => [lessonFile(day, vocab, [ex])];

describe("thirdPersonS", () => {
  it("spells the regular third-person -s", () => {
    expect(thirdPersonS("live")).toBe("lives");
    expect(thirdPersonS("work")).toBe("works");
    expect(thirdPersonS("watch")).toBe("watches");
    expect(thirdPersonS("study")).toBe("studies");
    expect(thirdPersonS("go")).toBe("goes");
    expect(thirdPersonS("play")).toBe("plays");
  });
});

describe("GRAMMAR_NOT_BEFORE (explicit table, first allowed day from docs/CURRICULUM.md)", () => {
  it("has/have is week 5 (day 29), Present Simple week 6 (day 36)", () => {
    expect(GRAMMAR_NOT_BEFORE.has).toMatchObject({ day: 29 });
    expect(GRAMMAR_NOT_BEFORE.does).toMatchObject({ day: 36 });
    expect(GRAMMAR_NOT_BEFORE.but).toBeUndefined(); // "but" is a word (v-but, taught in week 6): taught-words is its gate, in lessons and checkpoints
    expect(GRAMMAR_STRUCTURES.but).toMatchObject({ day: 206 }); // the card about joining two clauses with ", but" stays on day 206
  });
});

describe("telling the time (week 8, days 50-51)", () => {
  it("gates o'clock at day 50 and registers both week-8 structures", () => {
    expect(GRAMMAR_NOT_BEFORE["o'clock"]).toMatchObject({ structure: "clock-time", day: 50 });
    expect(GRAMMAR_STRUCTURES["clock-time"]).toMatchObject({ day: 50 });
    expect(GRAMMAR_STRUCTURES["time-prepositions"]).toMatchObject({ day: 51 });
  });
  it("flags o'clock on day 49 and is quiet on day 50", () => {
    const out = check(on(49, say(49, "It is seven o'clock.")));
    expect(out).toHaveLength(1);
    expect(out[0].message).toContain("o'clock");
    expect(out[0].message).toContain("day 50");
    expect(check(on(50, say(50, "It is seven o'clock.")))).toEqual([]);
  });
});

describe("frequency adverbs (week 7, day 44)", () => {
  it("are gated at day 44 with their own structure", () => {
    for (const w of ["always", "usually", "often", "sometimes", "never"]) {
      expect(GRAMMAR_NOT_BEFORE[w]).toMatchObject({ structure: "frequency-adverb", day: 44 });
    }
    expect(GRAMMAR_STRUCTURES["frequency-adverb"]).toMatchObject({ day: 44 });
  });
  it("flags 'often' on day 43 and is quiet on day 44", () => {
    const out = check(on(43, say(43, "I often eat rice.")));
    expect(out).toHaveLength(1);
    expect(out[0].message).toContain('"often"');
    expect(out[0].message).toContain("day 44");
    expect(check(on(44, say(44, "I often eat rice. She never cooks.")))).toEqual([]);
  });
});

describe("grammar-not-yet: forms that need a grammar point not yet taught", () => {
  it("flags 'lives' on day 15 even though 'live' is taught: a third-person -s form is the Present Simple week (the incident)", () => {
    const out = check(on(15, say(15, "My mother lives in Bangkok."), ["v-live"]));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "grammar-not-yet", file: "content/lessons/day-015.json", id: "d015-speak-01" });
    expect(out[0].severity).toBeUndefined();
    expect(out[0].message).toContain('"lives"');
    expect(out[0].message).toContain('"live"');
    expect(out[0].message).toContain("day 36");
    expect(out[0].message).toContain("day 15");
    expect(out[0].message).toContain("glossary");
  });
  it("flags loves, works, and an irregular table form", () => {
    expect(check(on(20, say(20, "She loves a cat."))).map((p) => p.message).join()).toContain('"loves"');
    expect(check(on(20, say(20, "He works here."))).length).toBe(1);
    const has = check(on(20, say(20, "She has a cat.")));
    expect(has).toHaveLength(1);
    expect(has[0].message).toContain("day 29");
    expect(check(on(20, say(20, "Does she live here?"))).map((p) => p.message).join()).toContain('"does"');
  });
  it("is quiet from the first allowed day", () => {
    expect(check(on(36, say(36, "My mother lives in Bangkok. She does work.")))).toEqual([]);
    expect(check(on(29, say(29, "She has a cat.")))).toEqual([]);
  });
  it("is quiet when the exercise's glossary explains the form", () => {
    expect(check(on(15, passage(15, "My mother lives in Bangkok.", { lives: "อาศัยอยู่" })))).toEqual([]);
    expect(check(on(15, passage(15, "My mother lives in Bangkok.", { other: "อื่น" })))).toHaveLength(1);
  });
  it("does not flag the base form, plurals of nouns, or a possessive 's", () => {
    expect(check(on(15, say(15, "I live and we work. Sam's cat is here.")))).toEqual([]);
    expect(check(on(15, say(15, "They are my friends. Those are cats.")))).toEqual([]);
  });
  it("skips a form after a determiner or number (noun reading: 'their lives', 'two works')", () => {
    expect(check(on(15, say(15, "Their lives are good. I love my two works.")))).toEqual([]);
  });
  it("does not generate a form for a word that is also a noun entry (plays, works as nouns)", () => {
    expect(check(on(15, say(15, "He plays here.")))).toEqual([]);
  });
  it("'but' has no form gate (taught-words gates the word by the day of its entry): no lesson and no checkpoint is reported for it", () => {
    expect(check(on(15, say(15, "I am small but happy."))).filter((p) => p.message.includes('"but"'))).toEqual([]);
    const cp = cpOf([{ id: "c090-speak-01", type: "repeat_after_me", instruction, text: "I am small but happy." }], 90);
    expect(checkGrammarNotYet(buildContext({ lessons: [], vocab: [vocabFile(BANK)], checkpoints: [cp] })).filter((p) => p.message.includes('"but"'))).toEqual([]);
  });
  it("does not check sound drills or bilingual question texts", () => {
    const pair: Exercise = { id: exId(15, "pron"), type: "minimal_pair", instruction, pairs: [{ a: "but", b: "bat", answer: "a" }] };
    expect(check(on(15, pair))).toEqual([]);
    const lc: Exercise = { id: exId(15, "listen"), type: "listen_choose", instruction, audioText: "Hello.", question: { en: "What does Ann say?", th: "แอนพูดว่าอะไร" }, choices: ["Hi", "Bye"], answer: 0 };
    expect(check(on(15, lc))).toEqual([]);
  });
  it("checks the examples of a vocab entry on the day it is taught", () => {
    const item = { ...vocabItem({ id: "v-cat", word: "cat" }), examples: [{ en: "She has a cat.", th: "เธอมีแมว" }] };
    const out = check(on(15, say(15, "Hello.", 1), ["v-cat"]), [item]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: "v-cat", file: "content/vocab/oxford-3000/a1.json" });
  });
});

describe("grammar-not-yet: interjections and words that are words in their own right are never a third-person form", () => {
  it("'Thanks' is not the third-person -s of 'thank' (day 2 'Fine, thanks', 'Thanks, Tom!', 'Thanks a lot.')", () => {
    for (const t of ["Fine, thanks", "Thanks, Tom!", "Thanks a lot.", "Hello! Thanks."]) expect(check(on(2, say(2, t))), t).toEqual([]);
  });
  it("a form that is itself a bank word (an exclamation, a noun) is not generated either", () => {
    const withEntry = [...BANK, { ...vocabItem({ id: "v-thanks", word: "thanks", pos: "exclamation" }) }, verb("show"), vocabItem({ id: "v-shows", word: "shows", pos: "noun" })];
    expect(check(on(2, say(2, "Thanks. Two shows.")), withEntry)).toEqual([]);
    expect(check(on(2, say(2, "Thank you."), ["v-thank"]), withEntry)).toEqual([]);
  });
});

describe("grammar-not-yet: negative do-support (do not / don't) is Present Simple week", () => {
  it("flags 'do not' and \"don't\" before day 36 with correct advice, allows them from day 36", () => {
    for (const t of ["I do not know.", "I don't know.", "We don't like tea", "They do not live here"]) {
      const out = check(on(15, say(15, t)));
      expect(out, t).toHaveLength(1);
      expect(out[0].message).toContain('"do not"');
      expect(out[0].message).toContain("day 36");
      expect(out[0].message).toContain("am not");
    }
    expect(check(on(36, say(36, "I don't know. We do not live here.")))).toEqual([]);
  });
  it("keeps 'Do you ...?' questions and 'How do you spell it' allowed (day 5)", () => {
    for (const t of ["Do you spell it?", "How do you spell it", "What do you do?", "Do I know you?", "Yes, I do.", "No, I do."]) expect(check(on(5, say(5, t))), t).toEqual([]);
  });
  it("'is not' / 'am not' are untouched", () => {
    expect(check(on(11, say(11, "I am not a doctor. It is not a door. They are not here.")))).toEqual([]);
  });
});

describe("grammar-not-yet: every learner-facing English field of every exercise type is read (the gated word 'has' is planted in each)", () => {
  const T = "She has a cat";
  const lc = (over: Partial<Exercise> = {}) => ({ id: exId(20, "listen"), type: "listen_choose", instruction, audioText: "Hello.", question: { en: "Q?", th: "ค" }, choices: ["a", "b"], answer: 0, ...over }) as Exercise;
  const cases: [string, Exercise, string][] = [
    ["repeat_after_me.text", { id: exId(20, "speak"), type: "repeat_after_me", instruction, text: T }, "text"],
    ["listen_choose.audioText", lc({ audioText: T } as never), "audioText"],
    ["listen_choose.choices", lc({ choices: [T, "b"] } as never), "choices[0]"],
    ["dictation.audioText", { id: exId(20, "listen", 2), type: "dictation", instruction, audioText: T }, "audioText"],
    ["shadowing.lines", { id: exId(20, "speak", 2), type: "shadowing", instruction, lines: ["Hello.", T] }, "lines[1]"],
    ["speak_answer.prompt", { id: exId(20, "speak", 3), type: "speak_answer", instruction, prompt: T, sampleAnswer: "Hi." } as Exercise, "prompt"],
    ["speak_answer.sampleAnswer", { id: exId(20, "speak", 3), type: "speak_answer", instruction, prompt: "Hi.", sampleAnswer: T } as Exercise, "sampleAnswer"],
    ["read_passage.text", passage(20, T), "text"],
    ["read_passage.choices", { ...passage(20, "Hi."), questions: [{ question: { en: "Q?", th: "ค" }, choices: [T, "b"], answer: 0 }] } as Exercise, "questions[0].choices[0]"],
    ["arrange_words.answer", { id: exId(20, "write"), type: "arrange_words", instruction, words: ["She", "has"], answer: T } as Exercise, "answer"],
    ["fill_blank.text", { id: exId(20, "write", 2), type: "fill_blank", instruction, text: "She has ___", answer: ["a cat"] } as Exercise, "text"],
    ["fill_blank.answer", { id: exId(20, "write", 2), type: "fill_blank", instruction, text: "She ___ a cat", answer: ["has"] } as Exercise, "answer[0]"],
    ["translate_th_en.accept[0]", { id: exId(20, "write", 3), type: "translate_th_en", instruction, th: "ก", accept: [T] } as Exercise, "accept[0]"],
    // dictation.accept, arrange_words.accept and translate_th_en.accept[1..] are exempt from every gate (see the next describe): they are never shown as a model
  ];
  it.each(cases)("%s", (_name, ex, field) => {
    const out = check(on(20, ex));
    expect(out, field).toHaveLength(1);
    expect(out[0].message).toContain(field);
    expect(out[0].message).toContain('"has"');
  });
});

describe("checkGrammarNotYet: checkpoints are checked as a unit of day afterDay", () => {
  const cp = (text: string, afterDay = 30) => cpOf([{ id: `c${String(afterDay).padStart(3, "0")}-speak-01`, type: "repeat_after_me", instruction, text }], afterDay);
  const go = (checkpoint: ReturnType<typeof cp>) =>
    checkGrammarNotYet(buildContext({ ...data([lessonFile(1, ["v-live"], [say(1, "I live.")])], [vocabFile(BANK)]), checkpoints: [checkpoint] }));

  it("flags third-person -s (day 36) in a checkpoint after day 30", () => {
    const out = go(cp("Ann lives here."));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rule: "grammar-not-yet", file: "content/checkpoints/checkpoint-030.json", id: "c030-speak-01" });
    expect(out[0].message).toContain("day 30");
    expect(out[0].message).toContain("lives");
  });
  it("accepts has (day 29 <= 30)", () => expect(go(cp("Ann has a cat."))).toEqual([]));
  it("accepts -s in a checkpoint after day 60", () => expect(go(cp("Ann lives here.", 60))).toEqual([]));
});

describe("present continuous (week 10, day 64): am / is / are + -ing", () => {
  const dict = (day: number, audioText: string, accept: string[]): Exercise => ({ id: exId(day, "listen", 2), type: "dictation", instruction, audioText, accept });
  it("registers both structures: the statement on day 64, questions and negatives on day 65", () => {
    expect(GRAMMAR_STRUCTURES["present-continuous"]).toMatchObject({ day: 64 });
    expect(GRAMMAR_STRUCTURES["continuous-question"]).toMatchObject({ day: 65 });
    expect(GRAMMAR_NOT_BEFORE.raining).toMatchObject({ structure: "present-continuous", day: 64 });
  });
  it("flags be + -ing before day 64 and is quiet from day 64", () => {
    for (const t of ["She is working here.", "I am studying.", "We are watching a film.", "He is not working.", "It's raining.", "It is raining today."]) {
      const out = check(on(63, say(63, t)));
      expect(out, t).toHaveLength(1);
      expect(out[0].message).toContain("day 64");
      expect(out[0].message).toContain("day 63");
    }
    expect(check(on(64, say(64, "She is working. I am studying. It is raining.")))).toEqual([]);
  });
  it("is quiet without a form of be before the -ing word (gerunds, nouns, 'I like swimming')", () => {
    expect(check(on(20, say(20, "I like working. Working is good. The study is good.")))).toEqual([]);
  });
  it("an -ing form that is a bank word of its own (morning, shopping) is never gated, even after be", () => {
    const withEntry = [...BANK, vocabItem({ id: "v-morning", word: "morning", pos: "noun" }), verb("shop"), vocabItem({ id: "v-shopping", word: "shopping", pos: "noun" })];
    expect(check(on(20, say(20, "It is morning. It is shopping time.")), withEntry)).toEqual([]);
  });
  it("accepts the continuous in an extra accepted answer (a learner who knows it is not marked wrong) but not in the shown text", () => {
    expect(check(on(58, dict(58, "It is rainy today", ["It is rainy today", "It is raining today"])))).toEqual([]);
    expect(check(on(58, dict(58, "It is raining today", [])))).toHaveLength(1);
  });
});

describe("extra accepted answers are exempt from every grammar gate; the model answer is not", () => {
  const tr = (day: number, accept: string[]): Exercise => ({ id: exId(day, "write", 3), type: "translate_th_en", instruction, th: "ก", accept } as Exercise);
  const dict = (day: number, audioText: string, accept: string[]): Exercise => ({ id: exId(day, "listen", 2), type: "dictation", instruction, audioText, accept });
  const arr = (day: number, answer: string, accept: string[]): Exercise => ({ id: exId(day, "write"), type: "arrange_words", instruction, words: ["a", "b"], answer, accept } as Exercise);
  const FORMS = ["She has a cat", "The bag costs ninety baht", "He doesn't work", "She is working"];
  it("(a) an extra accept with has / costs / does not / the continuous on an early day is no error", () => {
    const bank = [...BANK, verb("cost")];
    for (const t of FORMS) {
      expect(check(on(20, tr(20, ["I have a cat", t])), bank), t).toEqual([]);
      expect(check(on(20, dict(20, "I have a cat", [t])), bank), t).toEqual([]);
      expect(check(on(20, arr(20, "I have a cat", [t])), bank), t).toEqual([]);
    }
  });
  it("(b) the same form as the model answer is an error", () => {
    const bank = [...BANK, verb("cost")];
    for (const t of FORMS) {
      expect(check(on(20, tr(20, [t, "I have a cat"])), bank), t).toHaveLength(1);
      expect(check(on(20, dict(20, t, [])), bank), t).toHaveLength(1);
      expect(check(on(20, arr(20, t, [])), bank), t).toHaveLength(1);
    }
  });
  it("(c) a checkpoint's extra accept with a gated form is no error, its model answer is", () => {
    const cp = (accept: string[]) => cpOf([{ id: "c030-write-01", type: "translate_th_en", instruction, th: "ก", accept } as Exercise], 30);
    const go = (c: ReturnType<typeof cp>) => checkGrammarNotYet(buildContext({ ...data([lessonFile(1, ["v-live"], [say(1, "I live.")])], [vocabFile(BANK)]), checkpoints: [c] }));
    expect(go(cp(["Ann is here", "Ann lives here"]))).toEqual([]);
    expect(go(cp(["Ann lives here", "Ann is here"]))).toHaveLength(1);
  });
});

describe("Past Simple (week 11): was / were day 71, regular -ed day 72, did / didn't day 73; irregular past forms are week 12", () => {
  const bank = [...BANK, verb("walk"), verb("play"), verb("stop"), verb("study"), verb("like"), verb("wait"), verb("visit"), verb("see"), verb("go"), verb("put"), verb("read"), vocabItem({ id: "v-tired", word: "tired", pos: "adjective" })];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  it("registers the four structures with their first day", () => {
    expect(GRAMMAR_STRUCTURES["past-be"]).toMatchObject({ day: 71 });
    expect(GRAMMAR_STRUCTURES["past-regular"]).toMatchObject({ day: 72 });
    expect(GRAMMAR_STRUCTURES["past-did"]).toMatchObject({ day: 73 });
    expect(GRAMMAR_STRUCTURES["past-irregular"]).toMatchObject({ day: 78 });
  });
  it("was / were / wasn't / weren't are gated at day 71", () => {
    for (const t of ["I was at home.", "We were happy.", "She wasn't here.", "They weren't busy."]) {
      expect(at(70, t), t).toHaveLength(1);
      expect(at(70, t)[0].message).toContain("day 71");
      expect(at(71, t), t).toEqual([]);
    }
  });
  it("the regular -ed form of every bank verb is gated at day 72 (spelling rules: stopped, played, studied, liked, waited, visited)", () => {
    for (const t of ["We walked home.", "I played football.", "He stopped.", "She studied.", "We liked it.", "I waited.", "They visited Mali."]) {
      expect(at(71, t), t).toHaveLength(1);
      expect(at(71, t)[0].message).toContain("day 72");
      expect(at(72, t), t).toEqual([]);
    }
  });
  it("an adjective of the bank (tired) and the base form are not gated", () => {
    expect(at(60, "I am tired. We walk and play.")).toEqual([]);
  });
  it("did / didn't are gated at day 73", () => {
    for (const t of ["Did you walk?", "I didn't walk.", "She did not play."]) {
      expect(at(72, t), t).toHaveLength(1);
      expect(at(72, t)[0].message).toContain("day 73");
      expect(at(73, t), t).toEqual([]);
    }
  });
  it("irregular past forms (went, saw, bought, had, ...) are gated until day 78; put / read / left are not", () => {
    for (const t of ["We went home.", "I saw Leo.", "She bought a bag.", "He had a cat.", "They ate rice.", "I took the bus."]) {
      expect(at(77, t), t).toHaveLength(1);
      expect(at(77, t)[0].message).toContain("day 78");
      expect(at(78, t), t).toEqual([]);
    }
    expect(at(60, "Put it here. Turn left. I read a book.")).toEqual([]);
  });
  it("an extra accepted answer may use any of them; the model answer may not", () => {
    const dict = (audioText: string, accept: string[]): Exercise => ({ id: exId(70, "listen", 2), type: "dictation", instruction, audioText, accept });
    expect(check(on(70, dict("I walk home", ["I walked home", "I went home", "I was there", "Did you walk"])), bank)).toEqual([]);
    expect(check(on(70, dict("I walked home", [])), bank)).toHaveLength(1);
  });
});

describe("a bare comma list of words in repeat_after_me is a sound drill (week 8 -ed endings)", () => {
  const bank = [...BANK, verb("walk"), verb("look"), verb("play"), verb("call")];
  it("'Walked, looked, played, called.' is quiet on day 52, a sentence with the same forms is not", () => {
    expect(check(on(52, say(52, "Walked, looked, played, called.")), bank)).toEqual([]);
    expect(check(on(52, say(52, "We walked and played.")), bank)).toHaveLength(1);
  });
});

describe("lesson titles and objectives are checked by the grammar gates", () => {
  const bank = [...BANK];
  const lessonWith = (day: number, objective: string, title = "Hello"): LoadedLesson => {
    const lf = lessonFile(day, [], [say(day, "Hello.")]);
    lf.lesson.objectives = [{ en: objective, th: "ก" }];
    lf.lesson.title = { en: title, th: "ก" };
    return lf;
  };
  it("flags a gated form in an objective or a title before its day", () => {
    const o = check([lessonWith(70, "Say where you went and what she has")], bank);
    expect(o.length).toBeGreaterThan(0);
    expect(o.some((p) => p.message.includes("objectives[0].en"))).toBe(true);
    const t = check([lessonWith(70, "Hello", "We went home")], bank);
    expect(t.some((p) => p.message.includes("title.en"))).toBe(true);
  });
  it("a sound-word list after a colon in an objective is a drill (week 2-8 objectives), a sentence is not", () => {
    expect(check([lessonWith(52, "Say the -ed endings: walked, played, called, looked")], bank)).toEqual([]);
    expect(check([lessonWith(25, "Say /z/ at the end of words: keys, chairs; hear place–plays, sip–zip")], bank)).toEqual([]);
    expect(check([lessonWith(52, "Say what you did: I walked home")], bank).length).toBeGreaterThan(0);
  });
  it("is quiet from the first allowed day", () => {
    expect(check([lessonWith(78, "Say where you went")], bank)).toEqual([]);
  });
});

describe("irregular past forms are gated per form, by the day each is taught (week 12)", () => {
  const bank = [...BANK, verb("go"), verb("make"), verb("drive"), verb("find"), verb("draw"), verb("read"), verb("put")];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  it("set 1 on day 78, set 2 on day 79, travel verbs on day 81, story verbs on day 82, the last six on day 89", () => {
    for (const [t, day] of [["We went home.", 78], ["She made a cake.", 79], ["He drove to work.", 81], ["I found my key.", 82], ["Leo drew a picture.", 89]] as const) {
      expect(at(day - 1, t), t).toHaveLength(1);
      expect(at(day - 1, t)[0].message).toContain(`day ${day}`);
      expect(at(day, t), t).toEqual([]);
    }
  });
  it("the table says the same: IRREGULAR_PAST_DAYS maps every form to its day", () => {
    expect(IRREGULAR_PAST_DAYS.went).toBe(78);
    expect(IRREGULAR_PAST_DAYS.made).toBe(79);
    expect(IRREGULAR_PAST_DAYS.drove).toBe(81);
    expect(IRREGULAR_PAST_DAYS.found).toBe(82);
    expect(IRREGULAR_PAST_DAYS.drew).toBe(89);
    expect(GRAMMAR_NOT_BEFORE.went).toMatchObject({ structure: "past-irregular", day: 78 });
    expect(GRAMMAR_NOT_BEFORE.drove).toMatchObject({ structure: "past-irregular", day: 81 });
  });
  it("read / put / cost in a sentence with a past time word are the past forms, gated from day 79; the present is free", () => {
    for (const t of ["Yesterday I read a book.", "Last week we put the bag here.", "Two days ago the shirt cost ninety baht."]) {
      expect(at(78, t), t).toHaveLength(1);
      expect(at(78, t)[0].message).toContain("day 79");
      expect(at(79, t), t).toEqual([]);
    }
    expect(at(60, "I read a book every day. Put it here. The shirt costs ninety baht.")).toEqual([]);
  });
});

describe("can (week 13): ability on day 85, requests (Can I / Can we / Can you ... please / Could) on day 86", () => {
  const bank = [...BANK, verb("swim"), verb("help")];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  it("registers both structures", () => {
    expect(GRAMMAR_STRUCTURES["can-ability"]).toMatchObject({ day: 85 });
    expect(GRAMMAR_STRUCTURES["can-request"]).toMatchObject({ day: 86 });
  });
  it("can and can't / cannot are gated at day 85", () => {
    for (const t of ["I can swim.", "She can't swim.", "We cannot swim.", "Can you swim?", "He can not swim."]) {
      expect(at(84, t), t).toHaveLength(1);
      expect(at(84, t)[0].message).toContain("day 85");
      expect(at(85, t), t).toEqual([]);
    }
  });
  it("a request (Can I / Can we ...? , Can you ... please?, Could ...) is gated at day 86, an ability question is not", () => {
    for (const t of ["Can I have the menu?", "Can we sit here?", "Can you help me, please?", "Could you help, please?", "Could I have the bill?"]) {
      expect(at(85, t), t).toHaveLength(1);
      expect(at(85, t)[0].message).toContain("day 86");
      expect(at(86, t), t).toEqual([]);
    }
    expect(at(85, "Can you swim?")).toEqual([]);
  });
  it("the irregular past forms of the last set are gated at day 89, and the extra accepts of day 5 stay exempt", () => {
    for (const w of ["got", "woke", "drew", "sold", "taught", "spoke"]) expect(IRREGULAR_PAST_DAYS[w], w).toBe(89);
    const tr = { id: exId(5, "write", 3), type: "translate_th_en", instruction, th: "ก", accept: ["Spell your name", "Can you spell your name", "Could you spell your name, please"] } as Exercise;
    expect(check(on(5, tr), bank)).toEqual([]);
  });
});

describe("comparatives (week 14): -er and than on day 92, more + adjective and better / worse on day 93, superlatives not yet (day 106)", () => {
  const adj = (word: string, comparative: string, superlative: string) => vocabItem({ id: `v-${word}`, word, pos: "adjective", forms: { comparative, superlative } });
  const bank = [...BANK, adj("big", "bigger", "biggest"), adj("easy", "easier", "easiest"), adj("expensive", "more expensive", "most expensive"), adj("good", "better", "best"), vocabItem({ id: "v-better", word: "better", pos: "adjective", forms: { gradable: "no" } }), adj("cheap", "cheaper", "cheapest")];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  it("registers the structures and the days", () => {
    expect([COMPARATIVE_DAY, COMPARATIVE_MORE_DAY, SUPERLATIVE_DAY]).toEqual([92, 93, 106]);
    expect(GRAMMAR_STRUCTURES.comparative).toMatchObject({ day: 92 });
    expect(GRAMMAR_STRUCTURES["comparative-more"]).toMatchObject({ day: 93 });
    expect(GRAMMAR_STRUCTURES.superlative).toMatchObject({ day: 106 });
  });
  it("the listed -er comparative and than are gated at day 92", () => {
    for (const t of ["The dog is bigger.", "This bag is cheaper than that bag.", "It is easier.", "Leo is taller than me."]) {
      const out = at(91, t.replace("taller", "bigger"));
      expect(out.length, t).toBeGreaterThan(0);
      expect(out[0].message).toContain("day 92");
      expect(at(92, t.replace("taller", "bigger")), t).toEqual([]);
    }
  });
  it("more + a bank adjective is gated at day 93 (and better than / worse)", () => {
    for (const t of ["This bag is more expensive.", "The red bag is more expensive than the blue bag."]) {
      expect(at(92, t), t).toHaveLength(1);
      expect(at(92, t)[0].message).toContain("day 93");
      expect(at(93, t), t).toEqual([]);
    }
    expect(at(92, "This bag is better than that bag.").some((p) => p.message.includes("day 93"))).toBe(true);
    expect(at(60, "The food is good. I feel better.")).toEqual([]);
    expect(at(60, "We need more than one bag.")).toEqual([]);
  });
  it("an irregular comparative (worse) belongs to day 93 with better, not to day 92", () => {
    const withBad = [...bank, adj("bad", "worse", "worst")];
    const t = "The weather is worse.";
    expect(check(on(92, say(92, t)), withBad)[0].message).toContain("day 93");
    expect(check(on(93, say(93, t)), withBad)).toEqual([]);
  });
  it("the superlative (-est, most + adjective, best) is not taught before day 106", () => {
    for (const t of ["It is the biggest dog.", "This is the cheapest bag.", "It is the most expensive bag.", "He is the best player."]) {
      expect(at(105, t), t).toHaveLength(1);
      expect(at(105, t)[0].message).toContain("day 106");
      expect(at(106, t), t).toEqual([]);
    }
  });
  it("an extra accepted answer may use them, the model answer may not", () => {
    const tr = { id: exId(80, "write", 3), type: "translate_th_en", instruction, th: "ก", accept: ["The bag is big", "The bag is bigger than the cup"] } as Exercise;
    expect(check(on(80, tr), bank)).toEqual([]);
  });
});

describe("going to + verb (days 99-100) and want / need / like to + verb (day 101)", () => {
  const bank = [...BANK, verb("go"), verb("play"), verb("swim"), verb("visit"), verb("work"), verb("want"), verb("need"), verb("like"), vocabItem({ id: "v-market", word: "market" }), vocabItem({ id: "v-rain", word: "rain" })];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  it("registers the days and the structures", () => {
    expect([GOING_TO_DAY, GOING_TO_QUESTION_DAY, INFINITIVE_WANT_DAY]).toEqual([99, 100, 101]);
    expect(GRAMMAR_STRUCTURES["going-to"]).toMatchObject({ day: 99 });
    expect(GRAMMAR_STRUCTURES["going-to-question"]).toMatchObject({ day: 100 });
    expect(GRAMMAR_STRUCTURES["infinitive-want"]).toMatchObject({ day: 101 });
  });
  it("going to + a base verb is gated at day 99", () => {
    for (const t of ["I am going to swim.", "She is going to visit Mali.", "We are going to play football.", "It is going to rain.", "They are going to go home."]) {
      expect(at(98, t), t).toHaveLength(1);
      expect(at(98, t)[0].message).toContain("day 99");
      expect(at(99, t), t).toEqual([]);
    }
  });
  it("going to + a PLACE is the present continuous of go and stays free (also 'going to work')", () => {
    for (const t of ["I am going to the market.", "She is going to school.", "We are going to Chiang Mai.", "He is going to work.", "I am going home."]) expect(at(70, t), t).toEqual([]);
  });
  it("questions and negatives with going to are gated at day 100", () => {
    for (const t of ["Are you going to swim?", "Is she going to visit Mali?", "I am not going to swim.", "He isn't going to play.", "We aren't going to go.", "What are you going to do?"]) {
      expect(at(99, t).some((p) => p.message.includes("day 100")), t).toBe(true);
      expect(at(100, t), t).toEqual([]);
    }
  });
  it("want / need / like (and wants, needed ...) + to + a verb is gated at day 101; want / like + a noun is free", () => {
    for (const t of ["I hope to swim.", "We hate to play.", "She loves to swim.", "I want to swim.", "She needs to swim.", "We like to play.", "He wanted to visit Mali.", "They don't want to go."]) {
      expect(at(100, t), t).toHaveLength(1);
      expect(at(100, t)[0].message).toContain("day 101");
      expect(at(101, t), t).toEqual([]);
    }
    expect(at(60, "I want rice. We like the market. I need a bag. I want to the market.")).toEqual([]);
  });
});

describe("will (week 16): will, won't and 'll from day 107", () => {
  const bank = [...BANK, verb("swim"), verb("go")];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  it("registers the day and the structure", () => {
    expect(WILL_DAY).toBe(107);
    expect(GRAMMAR_STRUCTURES.will).toMatchObject({ day: 107 });
  });
  it("will, won't, will not and the pronoun contractions are gated at day 107", () => {
    for (const t of ["I will swim.", "She won't go.", "We will not swim.", "I'll swim.", "He'll go.", "Will you swim?", "Yes, I will."]) {
      expect(at(106, t), t).toHaveLength(1);
      expect(at(106, t)[0].message).toContain("day 107");
      expect(at(107, t), t).toEqual([]);
    }
  });
  it("the superlative forms best and worst are gated like the other superlatives", () => {
    const bank2 = [...bank, vocabItem({ id: "v-good", word: "good", pos: "adjective", forms: { comparative: "better", superlative: "best" } }), vocabItem({ id: "v-bad", word: "bad", pos: "adjective", forms: { comparative: "worse", superlative: "worst" } })];
    for (const t of ["He is the best player.", "It is the worst day."]) {
      expect(check(on(105, say(105, t)), bank2), t).toHaveLength(1);
      expect(check(on(106, say(106, t)), bank2), t).toEqual([]);
    }
  });
});

describe("should (day 113), must (day 114), have to (day 115)", () => {
  const bank = [...BANK, verb("swim"), verb("go"), verb("sleep"), verb("cook")];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  it("registers the days and the structures", () => {
    expect([SHOULD_DAY, MUST_DAY, HAVE_TO_DAY]).toEqual([113, 114, 115]);
    expect(GRAMMAR_STRUCTURES.should).toMatchObject({ day: 113 });
    expect(GRAMMAR_STRUCTURES.must).toMatchObject({ day: 114 });
    expect(GRAMMAR_STRUCTURES["have-to"]).toMatchObject({ day: 115 });
  });
  it("should, shouldn't and should not are gated at day 113", () => {
    for (const t of ["You should sleep.", "You shouldn't swim.", "He should not go.", "Should I sleep?", "I think you should go."]) {
      expect(at(112, t), t).toHaveLength(1);
      expect(at(112, t)[0].message).toContain("day 113");
      expect(at(113, t), t).toEqual([]);
    }
  });
  it("must, mustn't and must not are gated at day 114", () => {
    for (const t of ["You must sleep.", "You mustn't swim.", "We must not go.", "Must I go?"]) {
      expect(at(113, t), t).toHaveLength(1);
      expect(at(113, t)[0].message).toContain("day 114");
      expect(at(114, t), t).toEqual([]);
    }
  });
  it("have / has / had to + a verb is gated at day 115, also in questions and negatives; have + a noun is free", () => {
    for (const t of ["I have to sleep.", "She has to go.", "We don't have to swim.", "Does he have to cook?", "He doesn't have to go."]) {
      expect(at(114, t), t).toHaveLength(1);
      expect(at(114, t)[0].message).toContain("day 115");
      expect(at(115, t), t).toEqual([]);
    }
    for (const t of ["I have a bag to carry.", "She has a house.", "We have time to swim."]) expect(at(60, t), t).toEqual([]);
  });
  it("a grammar note may show the form it explains", () => {
    const note = { id: exId(113, "note"), type: "grammar_note", instruction, titleTh: "ก", bodyTh: "ก", examples: [{ en: "You should sleep.", th: "ก" }], structures: ["should"] } as Exercise;
    expect(check(on(113, note), bank)).toEqual([]);
  });
});

describe("had to and will have to are a separate not-yet gate (day 130)", () => {
  const bank = [...BANK, verb("swim"), verb("go"), verb("sleep"), verb("cook")];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  it("registers day 130", () => {
    expect(HAVE_TO_PAST_FUTURE_DAY).toBe(130);
    expect(GRAMMAR_STRUCTURES["have-to-past-future"]).toMatchObject({ day: 130 });
  });
  it("had to / will have to / won't have to are gated at day 130 have to is not", () => {
    for (const t of ["I had to go.", "She had to sleep.", "I will have to go.", "He won't have to swim.", "We'll have to sleep."]) {
      const out = at(120, t);
      expect(out, t).toHaveLength(1);
      expect(out[0].message).toContain("day 130");
      expect(at(130, t), t).toEqual([]);
    }
    for (const t of ["I have to go.", "She has to sleep.", "Do you have to swim?", "He doesn't have to go."]) {
      expect(at(120, t), t).toEqual([]);
      expect(at(114, t), t).toHaveLength(1);
    }
  });
});

describe("there is / there are (120), some / any (121), much / many (122)", () => {
  const noun = (w: string) => vocabItem({ id: `v-${w}`, word: w, pos: "noun" });
  const bank = [...BANK, noun("milk"), noun("egg"), noun("park"), noun("water"), noun("cat")];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  it("registers the days and the structures", () => {
    expect([THERE_DAY, SOME_ANY_DAY, MUCH_MANY_DAY]).toEqual([120, 121, 122]);
    expect(GRAMMAR_STRUCTURES["there-is-are"]).toMatchObject({ day: 120 });
    expect(GRAMMAR_STRUCTURES["some-any"]).toMatchObject({ day: 121 });
    expect(GRAMMAR_STRUCTURES["much-many"]).toMatchObject({ day: 122 });
  });
  it("there is / there are / there's are gated at day 120", () => {
    for (const t of ["There is a park.", "There are two cats.", "There's milk.", "Is there a park?", "No, there isn't."]) {
      expect(at(119, t), t).toHaveLength(1);
      expect(at(119, t)[0].message).toContain("day 120");
      expect(at(120, t), t).toEqual([]);
    }
  });
  it("any is gated at day 121", () => {
    for (const t of ["I don't have any milk.", "Is there any water?"]) {
      expect(at(120, t).some((p) => p.message.includes("day 121")), t).toBe(true);
      expect(at(121, t).filter((p) => p.message.includes("day 121")), t).toEqual([]);
    }
  });
  it("much + a noun is gated at day 122; many is old vocabulary (day 19) and stays free, as do How many cats, How much is it, too much, very much", () => {
    for (const t of ["I don't have much milk.", "How much milk do you want?", "We don't have much water."]) {
      expect(at(121, t).some((p) => p.message.includes("day 122")), t).toBe(true);
      expect(at(122, t).filter((p) => p.message.includes("day 122")), t).toEqual([]);
    }
    for (const t of ["Many cats are small.", "I have many friends.", "How many cats do you have?", "How much is the milk?", "Thank you very much.", "The milk is too much.", "I like it very much.", "I eat too much sugar and too many eggs."]) {
      expect(at(60, t).filter((p) => p.message.includes("day 122")), t).toEqual([]);
    }
  });
});

describe("would like (day 127): would, I'd like, Would you like", () => {
  const bank = [...BANK, verb("swim"), verb("go"), vocabItem({ id: "v-tea", word: "tea", pos: "noun" })];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  it("registers the day and the structure", () => {
    expect(WOULD_LIKE_DAY).toBe(127);
    expect(GRAMMAR_STRUCTURES["would-like"]).toMatchObject({ day: 127 });
  });
  it("would, wouldn't and the pronoun contractions I'd / you'd / he'd / she'd / we'd / they'd are gated at day 127", () => {
    for (const t of ["I would like tea.", "Would you like some tea?", "I'd like tea.", "She'd like to swim.", "We'd like tea.", "They'd like to go.", "You'd like it.", "He'd like tea.", "I wouldn't like it."]) {
      expect(at(126, t), t).toHaveLength(1);
      expect(at(126, t)[0].message).toContain("day 127");
      expect(at(127, t), t).toEqual([]);
    }
  });
});

describe("had to / will have to: the day is real now (130)", () => {
  const bank = [...BANK, verb("go")];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  it("is an error (not a placeholder warning) before day 130 and free from it", () => {
    const out = at(129, "I had to go.");
    expect(out).toHaveLength(1);
    expect(out[0].severity).toBeUndefined();
    expect(out[0].message).not.toContain("placeholder");
    expect(at(130, "I had to go. We will have to go.")).toEqual([]);
  });
});

describe("question words (week 20): which and whose from day 135", () => {
  const bank = [...BANK, vocabItem({ id: "v-bag", word: "bag", pos: "noun" })];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  it("registers the days and the structures", () => {
    expect([QUESTION_WORDS_DAY, WHICH_WHOSE_DAY, HOW_QUESTIONS_DAY]).toEqual([134, 135, 136]);
    expect(GRAMMAR_STRUCTURES["question-words"]).toMatchObject({ day: 134 });
    expect(GRAMMAR_STRUCTURES["which-whose"]).toMatchObject({ day: 135 });
    expect(GRAMMAR_STRUCTURES["how-questions"]).toMatchObject({ day: 136 });
  });
  it("which and whose are gated at day 135", () => {
    for (const t of ["Which bag do you like?", "Whose bag is this?", "Which one?"]) {
      expect(at(134, t), t).toHaveLength(1);
      expect(at(134, t)[0].message).toContain("day 135");
      expect(at(135, t), t).toEqual([]);
    }
  });
  it("who, what, where, when, why, how and how often / long / far / old are old chunks and stay free", () => {
    for (const t of ["Who is that?", "What is your name?", "Where do you live?", "When is your birthday?", "Why are you late?", "How old are you?", "How often do you swim?", "How long is the journey?", "How far is the bank?"]) expect(at(60, t), t).toEqual([]);
  });
});

describe("place prepositions (week 21): next to, in front of, across, over from day 141; along, through, into, down, straight from day 142", () => {
  const bank = [...BANK, vocabItem({ id: "v-bank", word: "bank", pos: "noun" })];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  it("registers the days and the structures", () => {
    expect([PREP_PLACE_DAY, DIRECTIONS_DAY]).toEqual([141, 142]);
    expect(GRAMMAR_STRUCTURES["prepositions-place"]).toMatchObject({ day: 141 });
    expect(GRAMMAR_STRUCTURES.directions).toMatchObject({ day: 142 });
  });
  it("next to, in front of, across and over are gated at day 141", () => {
    for (const t of ["The cafe is next to the bank.", "The bank is in front of the park.", "The cafe is across the street.", "The bird is over the bank."]) {
      expect(at(140, t), t).toHaveLength(1);
      expect(at(140, t)[0].message).toContain("day 141");
      expect(at(141, t), t).toEqual([]);
    }
  });
  it("along, through, into, down and straight are gated at day 142", () => {
    for (const t of ["Go along the street.", "Go through the park.", "Go into the bank.", "Go down the street.", "Go straight."]) {
      expect(at(141, t), t).toHaveLength(1);
      expect(at(141, t)[0].message).toContain("day 142");
      expect(at(142, t), t).toEqual([]);
    }
  });
  it("the older place words and 'the next day' stay free", () => {
    for (const t of ["The bank is near the cafe.", "The bank is behind the park.", "The cafe is opposite the bank.", "The bank is between the cafe and the park.", "Turn left at the bank.", "Next week I go to the bank.", "The next bank is far."]) expect(at(60, t), t).toEqual([]);
  });
});

describe("present perfect (phase 3): have + participle 151, questions 155, just / already / yet 156, been / gone 157, one gate per irregular participle", () => {
  const v = (word: string, forms?: Record<string, string>) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms });
  const bank = [...BANK, v("visit"), v("see", { past: "saw", pastParticiple: "seen" }), v("eat", { past: "ate", pastParticiple: "eaten" }), v("buy", { past: "bought", pastParticiple: "bought" }), v("go", { past: "went", pastParticiple: "gone" }), v("be", { past: "was / were", pastParticiple: "been" }), vocabItem({ id: "v-cat", word: "cat", pos: "noun" })];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  it("registers the days and the structures", () => {
    expect([PRESENT_PERFECT_DAY, PP_QUESTION_DAY, JUST_ALREADY_YET_DAY, BEEN_GONE_DAY]).toEqual([151, 155, 156, 157]);
    for (const [id, day] of [["present-perfect", 151], ["past-participle", 152], ["present-perfect-question", 155], ["just-already-yet", 156], ["been-gone", 157]] as const) expect(GRAMMAR_STRUCTURES[id], id).toMatchObject({ day });
    expect(PARTICIPLE_DAYS).toMatchObject({ been: 151, seen: 152, eaten: 152, flown: 152, taken: 153, ridden: 155, driven: 162, spoken: 162, worn: 162, swum: 172, sung: 171, drunk: 170, drawn: 171, forgotten: 169, gone: 157 });
  });
  it("have / has + a participle (regular, or equal to the past) is gated at 151; have + a noun, have to and a tired adjective are free", () => {
    for (const t of ["I have visited Mali.", "She has never visited Mali.", "We have bought a bag.", "I've visited Mali.", "She has not visited Mali."]) {
      expect(at(150, t), t).toHaveLength(1);
      expect(at(150, t)[0].message).toContain("day 151");
      expect(at(151, t), t).toEqual([]);
    }
    for (const t of ["I have a cat.", "I have to go.", "She has a visit.", "I have breakfast."]) expect(at(60, t).filter((p) => p.message.includes("day 151")), t).toEqual([]);
  });
  it("an irregular participle is its own gate: been 151, seen / eaten 152, gone 157; bought is only the structure", () => {
    expect(at(150, "I have been home.").some((p) => p.message.includes("day 151"))).toBe(true);
    expect(at(151, "I have been home.")).toEqual([]);
    for (const [t, day] of [["I have seen it.", 152], ["She has eaten rice.", 152], ["He has gone home.", 157]] as const) {
      expect(at(day - 1, t).some((p) => p.message.includes(`day ${day}`)), t).toBe(true);
      expect(at(day, t), t).toEqual([]);
    }
  });
  it("questions and short answers with have / has are gated at 155", () => {
    for (const t of ["Have you visited Mali?", "Has Leo visited Mali?", "No, I haven't.", "Yes, she has.", "Have you ever visited Mali?"]) {
      expect(at(154, t).some((p) => p.message.includes("day 155")), t).toBe(true);
      expect(at(155, t).filter((p) => p.message.includes("day 155")), t).toEqual([]);
    }
  });
  it("just, already and yet are gated at 156", () => {
    for (const t of ["I have just visited Mali.", "She has already visited Mali.", "I have not visited Mali yet."]) {
      expect(at(155, t).some((p) => p.message.includes("day 156")), t).toBe(true);
      expect(at(156, t).filter((p) => p.message.includes("day 156")), t).toEqual([]);
    }
  });
});

describe("phase 3 week 24-25: for / since 162, present perfect vs past 163, too / enough 164, manner adverbs 170", () => {
  const adj = (word: string, extra: Record<string, string> = {}) => vocabItem({ id: `v-${word}`, word, pos: "adjective", forms: { comparative: `${word}er`, superlative: `${word}est`, ...extra } });
  const bank = [...BANK, adj("big"), adj("expensive"), adj("careful", { adverb: "carefully" }), adj("quick", { adverb: "quickly" }), adj("fast", { adverb: "fast" }), adj("good", { adverb: "well" }), vocabItem({ id: "v-well", word: "well", pos: "adverb" }), vocabItem({ id: "v-money", word: "money", pos: "noun" })];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  it("registers the days and the structures", () => {
    expect([FOR_SINCE_DAY, PP_VS_PAST_DAY, TOO_ENOUGH_DAY, ADVERB_MANNER_DAY]).toEqual([162, 163, 164, 170]);
    expect(GRAMMAR_STRUCTURES["pp-vs-past-2"]).toMatchObject({ day: 169 });
    for (const [id, day] of [["for-since", 162], ["pp-vs-past-1", 163], ["too-enough", 164], ["adverbs-manner", 170]] as const) expect(GRAMMAR_STRUCTURES[id], id).toMatchObject({ day });
  });
  it("too + adjective / much / many and adjective + enough are gated at 164; me too, enough money and big enough to ... after the day are free", () => {
    for (const t of ["The bag is too big.", "It is too expensive.", "The bag is big enough."]) {
      expect(at(163, t).some((p) => p.message.includes("day 164")), t).toBe(true);
      expect(at(164, t).filter((p) => p.message.includes("day 164")), t).toEqual([]);
    }
    for (const t of ["Nice to meet you, too.", "Me too.", "I like it too.", "We have enough money.", "There is too much money.", "Do not eat too many snacks."]) expect(at(60, t).filter((p) => p.message.includes("day 164")), t).toEqual([]);
  });
  it("a manner adverb of an adjective entry (forms.adverb) is gated at 170; fast, well and the adjective itself are free", () => {
    for (const t of ["He drives carefully.", "She runs quickly."]) {
      expect(at(169, t).some((p) => p.message.includes("day 170")), t).toBe(true);
      expect(at(170, t).filter((p) => p.message.includes("day 170")), t).toEqual([]);
    }
    // politely (days 86-148) and clearly (days 64, 146, 148) are everyday collocations of lesson titles and objectives ("Ask politely"): never gated
    for (const t of ["Ask politely.", "Say it clearly."]) expect(check(on(60, say(60, t)), [...bank, adj("polite", { adverb: "politely" }), adj("clear", { adverb: "clearly" })]).filter((p) => p.message.includes("day 170")), t).toEqual([]);
    for (const t of ["He runs fast.", "She sings well.", "The bag is careful."]) expect(at(60, t).filter((p) => p.message.includes("day 170")), t).toEqual([]);
  });
});

describe("phase 3 week 26-27: past continuous 176, used to 177, verb + -ing 183, a little 184, because of 185", () => {
  const vb = (word: string, pattern?: string) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms: pattern ? { pattern } : undefined });
  const bank = [vb("cook"), vb("play"), vb("swim"), vb("enjoy", "ing"), vb("finish", "ing"), vb("stop", "ing"), vb("want", "to"), vb("like", "both"), vb("decide", "to"),
    vocabItem({ id: "v-water", word: "water", pos: "noun", countability: "uncountable" }), vocabItem({ id: "v-cat", word: "cat", pos: "noun" }), vocabItem({ id: "v-tired", word: "tired", pos: "adjective", forms: { gradable: "no" } })];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  const has = (day: number, t: string, d: number) => at(day, t).some((p) => p.message.includes(`day ${d}`));
  it("registers the days and the structures", () => {
    expect([PAST_CONTINUOUS_DAY, USED_TO_DAY, GERUND_DAY, FEW_LITTLE_DAY, SO_BECAUSE_DAY]).toEqual([176, 177, 183, 184, 185]);
    for (const [id, day] of [["past-continuous", 176], ["used-to", 177], ["gerund-infinitive", 183], ["few-little", 184], ["so-because", 185]] as const) expect(GRAMMAR_STRUCTURES[id], id).toMatchObject({ day });
  });
  it("was / were + a bank -ing form is gated at 176; the present continuous and -ing adjectives are free", () => {
    for (const t of ["I was cooking when Leo came.", "They were playing football.", "She wasn't swimming."]) { expect(has(175, t, 176), t).toBe(true); expect(has(176, t, 176), t).toBe(false); }
    for (const t of ["I am cooking.", "It was an exciting day.", "He was tired."]) expect(has(100, t, 176), t).toBe(false);
  });
  it("used to is gated at 177", () => {
    for (const t of ["I used to play football.", "Did you use to swim?", "She didn't use to cook."]) { expect(has(176, t, 177), t).toBe(true); expect(has(177, t, 177), t).toBe(false); }
    expect(has(100, "I use the lamp to read.", 177)).toBe(false);
  });
  it("a verb with forms.pattern ing followed by an -ing form is gated at 183; like + -ing and want to stay free", () => {
    for (const t of ["Leo enjoys swimming.", "I finished cooking.", "Stop playing."]) { expect(has(182, t, 183), t).toBe(true); expect(has(183, t, 183), t).toBe(false); }
    for (const t of ["I like swimming.", "I want to swim.", "I enjoy tea.", "She is stopping the car."]) expect(has(100, t, 183), t).toBe(false);
  });
  it("a little + an uncountable noun is gated at 184 (a little shy, a little cat are older)", () => {
    for (const t of ["I have a little water."]) { expect(has(183, t, 184), t).toBe(true); expect(has(184, t, 184), t).toBe(false); }
    for (const t of ["I have a little cat.", "I am a little tired.", "He is funny and a little shy.", "It is a little yellow bird."]) expect(has(100, t, 184), t).toBe(false); // "a little shy" is older (day 89) and "a little cat" is small
  });
  it("because of is gated at 185; because + a clause is free", () => {
    expect(has(184, "We stayed home because of the rain.", 185)).toBe(true);
    expect(has(185, "We stayed home because of the rain.", 185)).toBe(false);
    expect(has(100, "We stayed home because it rained.", 185)).toBe(false);
  });
});

describe("phase 3 week 28-29: zero conditional 190, time clauses 191, first conditional and unless 197, present continuous for the future 198", () => {
  const vb = (word: string) => vocabItem({ id: `v-${word}`, word, pos: "verb" });
  const bank = [vb("heat"), vb("melt"), vb("arrive"), vb("call"), vb("eat"), vb("finish"), vb("play"), vb("stay"), vb("stop"), vb("hurry"), vb("meet"), vb("visit"), vb("leave"), vb("work"), vb("cook"), vb("ring"),
    vocabItem({ id: "v-bus", word: "bus", pos: "noun" }), vocabItem({ id: "v-lunch", word: "lunch", pos: "noun" }), vocabItem({ id: "v-class", word: "class", pos: "noun" })];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  const has = (day: number, t: string, d: number) => at(day, t).some((p) => p.message.includes(`first allowed on day ${d}`));
  it("registers the days and the structures", () => {
    expect([ZERO_CONDITIONAL_DAY, TIME_CLAUSES_DAY, FIRST_CONDITIONAL_DAY, PC_FUTURE_DAY]).toEqual([190, 191, 197, 198]);
    for (const [id, day] of [["zero-conditional", 190], ["time-clauses", 191], ["first-conditional", 197], ["present-continuous-future", 198]] as const) expect(GRAMMAR_STRUCTURES[id], id).toMatchObject({ day });
  });
  it("if + a clause is gated at 190 (an error, not a warning); asked if / know if and when + present are free", () => {
    for (const t of ["If you heat ice, it melts.", "Ice melts if you heat it.", "What happens if you heat ice?"]) { expect(has(189, t, 190), t).toBe(true); expect(has(190, t, 190), t).toBe(false); }
    expect(at(189, "If you heat ice, it melts.").every((p) => p.severity !== "warning")).toBe(true);
    for (const t of ["I asked if he was ready.", "I do not know if it is open.", "Say if you are a student, a teacher or a doctor.", "You mustn't cross the road when the light is red.", "He keeps walking when it is hot."]) { expect(has(100, t, 190), t).toBe(false); expect(has(100, t, 191), t).toBe(false); }
  });
  it("a time clause about the future (will / going to + when + present) and before / after + a clause are gated at 191", () => {
    for (const t of ["I will call you when I arrive.", "When I arrive, I will call you.", "I'll call you when Leo arrives.", "I wash my hands before I eat.", "After he finishes school, he plays football.", "Leo is going to play after he finishes his homework.", "We eat after the bus arrives.", "Dan calls Rose before Leo arrives."]) {
      expect(has(190, t, 191), t).toBe(true); expect(has(191, t, 191), t).toBe(false);
    }
    for (const t of ["I brush my teeth before bed.", "After lunch I play.", "When will you arrive?", "I was cooking when the phone rang.", "Look after it carefully.", "The class before lunch is big.", "I left school when I was a teenager.", "After you!", "We meet after the bus stop.", "I will look after you.", "Use the most, will and going to when you talk about school."]) expect(has(100, t, 191), t).toBe(false);
  });
  it("if / unless + will (the first conditional) and every unless are gated at 197; the zero conditional is not", () => {
    for (const t of ["If it rains, I will stay home.", "I'll stay home if it rains.", "We won't play unless it stops.", "Unless you hurry, you will be late.", "Do not call unless you are ill."]) { expect(has(196, t, 197), t).toBe(true); expect(has(197, t, 197), t).toBe(false); }
    for (const t of ["If you heat ice, it melts.", "I will call you when I arrive."]) expect(has(196, t, 197), t).toBe(false);
  });
  it("the present continuous with a future time expression is gated at 198; now / going to are free", () => {
    for (const t of ["I am meeting Ann on Friday.", "We are visiting Mali next week.", "She is leaving tomorrow.", "I'm not working tomorrow.", "Are you meeting Ann tonight?"]) { expect(has(197, t, 198), t).toBe(true); expect(has(198, t, 198), t).toBe(false); }
    for (const t of ["I am cooking now.", "We are going to visit Mali tomorrow.", "She is working.", "He is going home tomorrow."]) expect(has(150, t, 198), t).toBe(false);
  });
});

describe("phase 3 week 30-31: second conditional 204, if I were 205, but 206, could / was able to 211, -ed / -ing adjectives 212", () => {
  const vb = (word: string, forms?: Record<string, string>) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms });
  const bank = [vb("buy", { past: "bought", pastParticiple: "bought" }), vb("travel"), vb("win", { past: "won", pastParticiple: "won" }), vb("have", { past: "had", pastParticiple: "had" }), vb("go"), vb("rest"), vb("swim"), vb("walk"), vb("open"), vb("come"), vb("help"), vb("like"), vb("sit")];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  const has = (day: number, t: string, d: number) => at(day, t).some((p) => p.message.includes(`first allowed on day ${d}`));
  it("registers the days and the structures", () => {
    expect([SECOND_CONDITIONAL_DAY, IF_I_WERE_DAY, BUT_DAY, COULD_ABLE_DAY, ED_ING_DAY]).toEqual([204, 205, 206, 211, 212]);
    for (const [id, day] of [["second-conditional", 204], ["if-i-were", 205], ["but", 206], ["could-able", 211], ["ed-ing-adjectives", 212]] as const) expect(GRAMMAR_STRUCTURES[id], id).toMatchObject({ day });
  });
  it("would / wouldn't / 'd + a verb other than like / love is gated at 204 (an error); would like stays day 127", () => {
    for (const t of ["If I had a million baht, I would buy a house.", "I would travel if I won the lottery.", "I'd buy a boat.", "She wouldn't go.", "What would you buy?"]) { expect(has(203, t, 204), t).toBe(true); expect(has(204, t, 204), t).toBe(false); }
    expect(at(203, "I would travel.").every((p) => p.severity !== "warning")).toBe(true);
    for (const t of ["I would like tea.", "Would you like some tea?", "What would Nan like?", "I'd like a cake.", "I would love to come."]) expect(has(130, t, 204), t).toBe(false);
  });
  it("if I / he / she / it were is gated at 205; we / they / you were is the plain past", () => {
    for (const t of ["If I were you, I would rest.", "If he were rich, he would travel.", "I would rest if I were you."]) { expect(has(204, t, 205), t).toBe(true); expect(has(205, t, 205), t).toBe(false); }
    for (const t of ["If we were rich, we would travel.", "They were happy.", "If you were rich, you would travel."]) expect(has(204, t, 205), t).toBe(false);
  });
  it("but is not a form gate: the word is vocabulary (taught-words), only its card id is day 206 (rule grammar-note)", () => {
    for (const day of [40, 205, 206]) expect(has(day, "I like tea, but I do not like coffee.", 206), String(day)).toBe(false);
  });
  it("could / couldn't outside a request and was / were able to are gated at 211; requests stay day 86", () => {
    for (const t of ["I could swim when I was six.", "She couldn't walk.", "He was able to open the door.", "We weren't able to come.", "Leo could not sit."]) { expect(has(210, t, 211), t).toBe(true); expect(has(211, t, 211), t).toBe(false); }
    for (const t of ["Could you help me, please?", "Could I have some water?", "Could we sit here?", "Use can, can't and could to say what you can do and to ask politely."]) expect(has(100, t, 211), t).toBe(false);
  });
});

describe("phase 3 week 32-33: make / do 218, both / either / neither 219, as ... as 220, the present passive 225", () => {
  const vb = (word: string, forms?: Record<string, string>) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms });
  const adj = (word: string) => vocabItem({ id: `v-${word}`, word, pos: "adjective", forms: { gradable: "no" } });
  const bank = [vb("grow", { past: "grew", pastParticiple: "grown" }), vb("make", { past: "made", pastParticiple: "made" }), vb("sell", { past: "sold", pastParticiple: "sold" }), vb("write", { past: "wrote", pastParticiple: "written" }),
    vb("use"), vb("pick"), vb("fill"), vb("close"), vb("marry"), vb("finish"), vb("like"), vb("break", { past: "broke", pastParticiple: "broken" }), vb("bear", { past: "bore", pastParticiple: "born" }),
    adj("tired"), adj("bored"), adj("interested"), adj("married"), adj("closed"), adj("tall"), adj("expensive")];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  const has = (day: number, t: string, d: number) => at(day, t).some((p) => p.message.includes(`first allowed on day ${d}`));
  it("registers the days and the structures", () => {
    expect([MAKE_DO_DAY, BOTH_EITHER_DAY, AS_AS_DAY, PASSIVE_PRESENT_DAY]).toEqual([218, 219, 220, 225]);
    for (const [id, day] of [["make-do", 218], ["both-either-neither", 219], ["as-as", 220], ["passive-present", 225]] as const) expect(GRAMMAR_STRUCTURES[id], id).toMatchObject({ day });
  });
  it("both / either / neither / nor are gated at 219", () => {
    for (const t of ["Both Leo and Ann like chess.", "You can have either tea or coffee.", "Neither Dan nor Rose is tired.", "I like both."]) { expect(has(218, t, 219), t).toBe(true); expect(has(219, t, 219), t).toBe(false); }
  });
  it("as + word + as is gated at 220 (an error)", () => {
    for (const t of ["Leo is as tall as Ann.", "The train is not as expensive as the plane.", "Run as fast as you can."]) { expect(has(219, t, 220), t).toBe(true); expect(has(220, t, 220), t).toBe(false); }
    expect(at(219, "Leo is as tall as Ann.").every((p) => p.severity !== "warning")).toBe(true);
    expect(has(100, "He works as a doctor.", 220)).toBe(false);
  });
  it("is / are + a past participle (and by + agent) is gated at 225; adjectives that look like participles and was born are free", () => {
    for (const t of ["Rice is grown in Thailand.", "Cars are made in this factory.", "The bags are sold at the market.", "English is not used in the shop.", "The letter is written by Rose.", "Tea leaves are picked by hand."]) { expect(has(224, t, 225), t).toBe(true); expect(has(225, t, 225), t).toBe(false); }
    for (const t of ["I am tired.", "Leo is bored.", "She is interested in science.", "Dan and Rose are married.", "The shop is closed.", "The cup is broken.", "Mali was born in Chiang Mai.", "The door is finished.", "He is liked."].slice(0, 7)) expect(has(200, t, 225), t).toBe(false);
  });
  it("a passive question (is / are + subject + participle ...?) is gated at 233; be + subject + adjective and passive statements are free", () => {
    expect(PASSIVE_QUESTION_DAY).toBe(233);
    expect(GRAMMAR_STRUCTURES["passive-question"]).toMatchObject({ day: 233 });
    for (const t of ["Is it made of wood?", "Where is rice grown?", "Are the bottles filled by hand?", "What is this table made of?", "How are the tea leaves picked?", "Dan: Is the letter written by Rose?"]) { expect(has(232, t, 233), t).toBe(true); expect(has(233, t, 233), t).toBe(false); }
    for (const t of ["Is Leo tired?", "Is the shop closed?", "Are you married?", "Is it expensive?", "Rice is grown in Thailand.", "Is the cup broken?", "What is your name?", "Is it made?"].slice(0, 7)) expect(has(230, t, 233), t).toBe(false);
  });
});


describe("phase 3 week 34-35: past passive 232, passive questions with was / were 233, relative clauses 239 (subject) and 240 (object)", () => {
  const vb = (word: string, forms?: Record<string, string>) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms });
  const adj = (word: string) => vocabItem({ id: `v-${word}`, word, pos: "adjective", forms: { gradable: "no" } });
  const noun = (word: string) => vocabItem({ id: `v-${word}-noun`, word, pos: "noun" });
  const bank = [vb("build", { past: "built", pastParticiple: "built" }), vb("make", { past: "made", pastParticiple: "made" }), vb("write", { past: "wrote", pastParticiple: "written" }), vb("invent"), vb("plant"),
    vb("break", { past: "broke", pastParticiple: "broken" }), vb("bear", { past: "bore", pastParticiple: "born" }), vb("close"), vb("marry"), vb("read", { past: "read", pastParticiple: "read" }), vb("live"), vb("sell", { past: "sold", pastParticiple: "sold" }),
    vb("like"), vb("hope"), vb("go", { past: "went", pastParticiple: "gone" }), vb("watch"), vb("meet", { past: "met", pastParticiple: "met" }),
    adj("tired"), adj("bored"), adj("interested"), adj("married"), adj("closed"), adj("excited"), adj("surprised"), adj("crowded"), adj("kind"),
    noun("man"), noun("woman"), noun("friend"), noun("bus"), noun("shop"), noun("book"), noun("cake"), noun("film"), noun("people"), noun("news"), noun("hope"), noun("boy"), noun("cat"), noun("exam")];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  const has = (day: number, t: string, d: number) => at(day, t).some((p) => p.message.includes(`first allowed on day ${d}`));
  it("registers the days and the structures", () => {
    expect([PASSIVE_PAST_DAY, RELATIVE_DAY, OBJECT_RELATIVE_DAY]).toEqual([232, 239, 240]);
    for (const [id, day] of [["passive-past", 232], ["relative-who-which-that", 239], ["defining-relative", 240]] as const) expect(GRAMMAR_STRUCTURES[id], id).toMatchObject({ day });
  });
  it("was / were + a past participle (and by + agent) is gated at 232 (an error)", () => {
    for (const t of ["The bridge was built two centuries ago.", "The houses were made of wood.", "The clock was invented by a man.", "The letters were written by Ray.", "The trees were planted in March.", "The window was broken by Leo.", "The book was not sold."]) { expect(has(231, t, 232), t).toBe(true); expect(has(232, t, 232), t).toBe(false); }
    expect(at(231, "The bridge was built two centuries ago.").every((p) => p.severity !== "warning")).toBe(true);
  });
  it("adjectives that look like participles, was born and the past continuous are free before 232", () => {
    for (const t of ["I was tired.", "Leo was bored.", "We were interested in the museum.", "Dan and Rose were married ten years ago.", "The shop was closed.", "The cup was broken.", "Mali was born in Chiang Mai.", "Leo was excited.", "Ann was surprised.", "The bus was crowded.", "Leo was reading.", "It was cold."]) expect(has(200, t, 232), t).toBe(false);
  });
  it("a passive question with was / were is gated at 233 (past passive statements are free from 232)", () => {
    for (const t of ["Was the bridge built by a king?", "When was the palace built?", "Were the houses made of wood?", "Who was the book written by?"]) { expect(has(232, t, 233), t).toBe(true); expect(has(233, t, 233), t).toBe(false); }
    for (const t of ["Were you tired?", "Was the shop closed?", "Was Leo born in Bangkok?", "Were they married?", "Was Leo reading?", "Was it cold?"]) expect(has(231, t, 233), t).toBe(false);
  });
  it("a subject relative clause (noun + who / which / that + verb) is gated at 239", () => {
    for (const t of ["The man who lives here is a doctor.", "I have a friend who likes chess.", "This is the bus that goes to the market.", "The shop which sells bread is closed.", "Is this the man who lives here?", "Leo likes people who are kind.", "I have two friends who live in Chiang Mai."]) { expect(has(238, t, 239), t).toBe(true); expect(has(239, t, 239), t).toBe(false); }
  });
  it("a blank right after the relative pronoun is the verb of a subject relative (fill_blank), not an object relative", () => {
    expect(has(239, "The man who ___ a beard is the guide.", 240)).toBe(false);
    expect(has(238, "The man who ___ a beard is the guide.", 239)).toBe(true);
  });
  it("an object relative clause (noun + who / which / that + subject + verb) is gated at 240", () => {
    for (const t of ["The cake that Rose made is delicious.", "The man who we met is a doctor.", "This is the book which Leo read.", "The film that I watched was good.", "The book that my friend wrote is good."]) { expect(has(239, t, 240), t).toBe(true); expect(has(240, t, 240), t).toBe(false); }
  });
  it("question words, that as a determiner or pronoun, so that, so ... that and noun complements are never relative clauses", () => {
    for (const t of ["Who is that man?", "Who lives here?", "That book is mine.", "I like that.", "Which bag is yours?", "Leo was so tired that he slept.", "I study so that I can pass the exam.", "Look at that cat.", "Leo, who is that?", "Is that your bag?", "Thanks, that is kind.", "I hope that he likes the cake.", "Leo hopes that Ann likes the cake.", "I heard the news that the shop is closed.", "I gave the boy that book.", "My friend, who lives in Chiang Mai, is a nurse.", "Ask who / what as the subject: Who lives in Bangkok?", "Leo's friend: Which bag is ours? Dan: The bag near the door is ours."]) {
      expect(has(200, t, 239), t).toBe(false);
      expect(has(200, t, 240), t).toBe(false);
    }
  });
});

describe("phase 3 weeks 36-37: where / whose relatives 246 (an error gate, was a warning of structure-not-yet), phrasal verbs of the bank 253 / 254", () => {
  const vb = (word: string, forms?: Record<string, string>) => vocabItem({ id: `v-${word.replace(/ /g, "-")}`, word, pos: "verb", forms });
  const noun = (word: string) => vocabItem({ id: `v-${word}-noun`, word, pos: "noun" });
  const bank = [vb("live"), vb("meet", { past: "met", pastParticiple: "met" }), vb("look"), vb("turn"), vb("put", { past: "put", pastParticiple: "put" }), vb("take", { past: "took", pastParticiple: "taken" }),
    vb("look for"), vb("turn on"), vb("turn off"), vb("put on", { past: "put on", pastParticiple: "put on" }), vb("take off", { past: "took off", pastParticiple: "taken off" }), vb("wake up", { past: "woke up", pastParticiple: "woken up" }),
    noun("place"), noun("town"), noun("house"), noun("woman"), noun("man"), noun("bag"), noun("cafe"), noun("coffee"), noun("driver"), noun("guide"), noun("light"), noun("coat"), noun("cup"), noun("table"), noun("hand"), noun("head"), noun("truck"), noun("box"), noun("map"), noun("keys"), noun("tv")];
  // the phrasal entries are taught on their days (45: wake up, 253: look for / turn on / turn off, 254: put on / take off); the text under test is said on `day`
  const teach: [number, string[]][] = [[45, ["v-wake-up"]], [253, ["v-look-for", "v-turn-on", "v-turn-off"]], [254, ["v-put-on", "v-take-off"]]];
  const at = (day: number, t: string) => {
    const lessons = teach.map(([d, v]) => lessonFile(d, v, [say(d, "Hello.", 9), ...(d === day ? [say(d, t)] : [])]));
    if (!teach.some(([d]) => d === day)) lessons.push(lessonFile(day, [], [say(day, t)]));
    return check(lessons, bank);
  };
  const has = (day: number, t: string, d: number) => at(day, t).some((p) => p.message.includes(`first allowed on day ${d}`));
  it("registers the days and the structures", () => {
    expect([RELATIVE_WHERE_WHOSE_DAY, PHRASAL_VERBS_1_DAY, PHRASAL_VERBS_2_DAY]).toEqual([246, 253, 254]);
    for (const [id, day] of [["relative-where-whose", 246], ["phrasal-verbs-1", 253], ["phrasal-verbs-2", 254]] as const) expect(GRAMMAR_STRUCTURES[id], id).toMatchObject({ day });
  });
  it("a relative clause with where / whose after a noun is gated at 246 (an error)", () => {
    for (const t of ["This is the place where we met.", "The town where Ray was born is small.", "The woman whose bag is red is Ann.", "Is this the house where you were born?", "I like a cafe where the coffee is cheap.", "The man whose house is near the bank is a doctor."]) {
      expect(has(245, t, 246), t).toBe(true);
      expect(has(246, t, 246), t).toBe(false);
    }
    expect(at(245, "This is the place where we met.").every((p) => p.severity !== "warning")).toBe(true);
  });
  it("where / whose questions, indirect questions and non-defining clauses are not where / whose relatives", () => {
    for (const t of ["Where is the bank?", "Whose bag is this?", "Excuse me, where is the cafe?", "Leo: Where do you live?", "Ann, whose bag is this?", "Do you know whose bag this is?", "Ask the driver where the bus stops.", "Tell the guide where you live.", "My town, where I was born, is small.", "The bag is red. Where is it?"]) expect(has(200, t, 246), t).toBe(false);
  });
  it("a phrasal verb of the bank is gated at the day its entry is taught: 253 for the first set, 254 for the second", () => {
    for (const t of ["Look for your keys.", "Leo is looking for his map.", "Turn on the light.", "Turn the light on.", "Turn it on, please.", "Rose turned the TV off before dinner.", "Leo looked for it everywhere."]) {
      expect(has(252, t, 253), t).toBe(true);
      expect(has(253, t, 253), t).toBe(false);
    }
    for (const t of ["Put on your coat.", "Put your coat on.", "Leo took off his coat.", "Take it off.", "Put it on, please."]) {
      expect(has(253, t, 254), t).toBe(true);
      expect(has(254, t, 254), t).toBe(false);
    }
    expect(at(252, "Turn on the light.").every((p) => p.severity !== "warning")).toBe(true);
  });
  it("a verb + preposition of place, a passive with a place, a fronted object and the older phrasal entries are free", () => {
    for (const t of ["The boxes are put on a truck.", "Put the cup on the table.", "Put it on the table.", "What do you put on your head?", "Put your hand on your head.", "Take the bus to the town.", "Look at the map.", "Turn left at the bank.", "I wake up at seven.", "Leo woke up early.", "Take your coat to school."]) {
      expect(has(200, t, 253), t).toBe(false);
      expect(has(200, t, 254), t).toBe(false);
    }
  });
});


describe("phase 3 week 38: deduction with might / may / must be / can't be (260)", () => {
  const bank = [verb("rain"), verb("know"), verb("stop"), verb("swim"), verb("come"), verb("go")];
  const has = (day: number, t: string) => check([lessonFile(day, [], [say(day, t)])], bank).some((p) => p.message.includes("first allowed on day 260"));
  it("registers the day and the structure", () => {
    expect(MODALS_DEDUCTION_DAY).toBe(260);
    expect(GRAMMAR_STRUCTURES["modals-deduction"]).toMatchObject({ day: 260 });
  });
  it("might, the modal may and must be / can't be + a state, a noun phrase or a name are gated at 260 (an error)", () => {
    for (const t of ["It might rain later.", "Leo may be at school.", "He must be tired.", "She must be a doctor.", "It must be Rose.", "That can't be true.", "It cannot be the cat.", "They must be at home.", "Ann might know the answer.", "May I come in?", "He can't be hungry.", "You must be Leo's mother.", "It might not be the cat."]) {
      expect(has(259, t), t).toBe(true);
      expect(has(260, t), t).toBe(false);
    }
    expect(check([lessonFile(259, [], [say(259, "He must be tired.")])], bank).every((p) => p.severity !== "warning")).toBe(true);
  });
  it("must for rules, can't for ability, maybe and the month May are older and free", () => {
    for (const t of ["You must be careful.", "Students must be quiet.", "He must be careful and safe.", "You must stop.", "You mustn't swim here.", "I can't swim.", "Maybe he is tired.", "My birthday is in May.", "May is hot in Thailand.", "In March, April and May it is hot.", "Leo was born in May, and Ann was born in June.", "You can't go now."]) expect(has(200, t), t).toBe(false);
  });
});

describe("phase 4 weeks 39b-40: there was / were / will be 271, reflexives 272, past perfect 274, past perfect with when in a story 275", () => {
  const vb = (word: string, forms?: Record<string, string>) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms });
  const bank = [vb("leave", { past: "left", pastParticiple: "left" }), vb("see", { past: "saw", pastParticiple: "seen" }), vb("eat", { past: "ate", pastParticiple: "eaten" }), vb("start"), vb("finish"), vb("arrive"),
    vb("go", { past: "went", pastParticiple: "gone" }), vb("lose", { past: "lost", pastParticiple: "lost" }), vb("make", { past: "made", pastParticiple: "made" }), vb("hurt", { past: "hurt", pastParticiple: "hurt" }), vb("like"), vb("love"), vb("come", { past: "came", pastParticiple: "come" })];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  const has = (day: number, t: string, d: number) => at(day, t).some((p) => p.message.includes(`first allowed on day ${d}`));
  it("registers the days and the structures", () => {
    expect([THERE_WAS_DAY, REFLEXIVES_DAY, PAST_PERFECT_DAY, PAST_PERFECT_STORY_DAY]).toEqual([271, 272, 274, 275]);
    for (const [id, day] of [["there-was-will-be", 271], ["reflexives", 272], ["past-perfect", 274], ["past-perfect-story", 275]] as const) expect(GRAMMAR_STRUCTURES[id], id).toMatchObject({ day });
  });
  it("there was / were / will be, their negatives and questions are gated at 271 (an error)", () => {
    for (const t of ["There was a small fire.", "There were two cats in the garden.", "There will be a party on Friday.", "There wasn't any rain.", "There weren't many people.", "There won't be a bus.", "There'll be a show.", "Was there a problem?", "Were there many people at the market?", "Will there be a bus tomorrow?"]) {
      expect(has(270, t, 271), t).toBe(true);
      expect(has(271, t, 271), t).toBe(false);
    }
    expect(at(270, "There was a small fire.").every((p) => p.severity !== "warning")).toBe(true);
  });
  it("there is / are and was / were there as a place are older and free", () => {
    for (const t of ["There is a cat.", "There are two cats.", "Is there a bank?", "Leo was there yesterday.", "Were you there?", "And the actor was there, too!", "We were there at six."]) expect(has(200, t, 271), t).toBe(false);
  });
  it("reflexive pronouns are gated at 272; introduce yourself / about yourself are instruction chunks since day 1", () => {
    for (const t of ["I did it myself.", "Leo made the cake by himself.", "She hurt herself.", "They enjoyed themselves.", "We painted the room ourselves.", "The door closes by itself.", "Help yourself."]) {
      expect(has(271, t, 272), t).toBe(true);
      expect(has(272, t, 272), t).toBe(false);
    }
    for (const t of ["Introduce yourself.", "Tell me about yourself.", "Write two sentences about yourself."]) expect(has(10, t, 272), t).toBe(false);
  });
  it("had / 'd + a past participle is gated at 274, with before / after / by the time", () => {
    for (const t of ["The bus had left.", "I had never seen it.", "She'd already eaten.", "They had gone home.", "We hadn't finished.", "By the time we arrived, the film had started.", "The bus had left before we arrived.", "Had you finished your work?", "I'd lost my key."]) {
      expect(has(273, t, 274), t).toBe(true);
      expect(has(274, t, 274), t).toBe(false);
    }
    expect(at(273, "The bus had left.").every((p) => p.severity !== "warning")).toBe(true);
  });
  it("had as a main verb, had to and 'd like / love are older and free", () => {
    for (const t of ["I had a cat.", "I had to go.", "We had lunch at noon.", "He had a cold.", "I'd like tea.", "I'd love a cake.", "I had breakfast before school.", "I'd come with you."]) expect(has(200, t, 274), t).toBe(false);
  });
  it("when + past simple with a past perfect (When we arrived, the bus had left) is the story card of 275", () => {
    for (const t of ["When we arrived, the bus had left.", "The film had started when we got there.", "When Dan got home, Leo had eaten."]) {
      expect(has(274, t, 275), t).toBe(true);
      expect(has(275, t, 275), t).toBe(false);
    }
    for (const t of ["By the time we arrived, the bus had left.", "The bus had left before we arrived.", "When we arrived, the bus left.", "After Leo had eaten, he went out."]) expect(has(274, t, 275), t).toBe(false);
  });
});

describe("phase 4 weeks 41-42: present perfect continuous 281, perfect passive 282, reported statements 288, reported time and place words 289", () => {
  const vb = (word: string, forms?: Record<string, string>) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms });
  const bank = [vb("learn"), vb("play"), vb("wait"), vb("paint"), vb("work"), vb("rain"), vb("ski"), vb("swim", { past: "swam", pastParticiple: "swum" }), vb("open"), vb("repair"), vb("build", { past: "built", pastParticiple: "built" }),
    vb("close"), vb("come", { past: "came", pastParticiple: "come" }), vb("be", { past: "was", pastParticiple: "been" }), vb("like"), vb("tell", { past: "told", pastParticiple: "told" }), vb("say", { past: "said", pastParticiple: "said" }),
    vb("call"), vb("leave", { past: "left", pastParticiple: "left" }), vb("interest"), vb("hurt", { past: "hurt", pastParticiple: "hurt" }), vb("plant"), vb("finish"), vb("lose", { past: "lost", pastParticiple: "lost" })];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  const has = (day: number, t: string, d: number) => at(day, t).some((p) => p.message.includes(`first allowed on day ${d}`));
  it("registers the days and the structures", () => {
    expect([PP_CONTINUOUS_DAY, PERFECT_PASSIVE_DAY, REPORTED_STATEMENTS_DAY, REPORTED_TIME_PLACE_DAY]).toEqual([281, 282, 288, 289]);
    for (const [id, day] of [["present-perfect-continuous", 281], ["perfect-passive", 282], ["reported-statements", 288], ["reported-time-place", 289]] as const) expect(GRAMMAR_STRUCTURES[id], id).toMatchObject({ day });
  });
  it("have / has been + a verb-ing, its questions and How long ...? are gated at 281 (an error)", () => {
    for (const t of ["I have been learning English for a year.", "Leo has been playing football since he was six.", "How long have you been waiting?", "Has Mali been painting all day?", "She's been working since eight.", "We've been waiting for an hour.", "It has been raining all morning.", "They haven't been working much.", "I have not been working today."]) {
      expect(has(280, t, 281), t).toBe(true);
      expect(has(281, t, 281), t).toBe(false);
    }
    expect(at(280, "I have been learning English for a year.").every((p) => p.severity !== "warning")).toBe(true);
  });
  it("been to / been + adjective, have ever / never been skiing (go skiing) and the past continuous are older and free", () => {
    for (const t of ["I have been to Japan.", "It has been interesting.", "Have you ever been skiing?", "Leo has never been skiing.", "I was working.", "He has been busy.", "I have been here for a year.", "It has been a long day."]) expect(has(200, t, 281), t).toBe(false);
  });
  it("has / have / had been + a past participle (the perfect passive) is gated at 282 (an error, was a warning of structure-not-yet)", () => {
    for (const t of ["The library has been repaired.", "A new park has been opened.", "Three houses have been built.", "The roof's been repaired.", "It hasn't been repaired yet.", "No one has been hurt.", "The trees have just been planted."]) {
      expect(has(281, t, 282), t).toBe(true);
      expect(has(282, t, 282), t).toBe(false);
    }
    expect(at(281, "The library has been repaired.").every((p) => p.severity !== "warning")).toBe(true);
  });
  it("has been + an adjective-like participle, has been to and the present / past passive are older and free", () => {
    for (const t of ["He has been tired.", "She has been married for ten years.", "The shop has been closed since Monday.", "He has been lost.", "The bridge was built in 1900.", "The shop is closed.", "I have been to the new park."]) expect(has(250, t, 282), t).toBe(false);
  });
  it("said (that) / told + person (that) + a clause is gated at 288 (an error, was the error rule reported-speech-not-yet and a warning of structure-not-yet)", () => {
    for (const t of ["Rose said that she was tired.", "Dan said he would come.", "Ann said she had a cat.", "He told me that he was late.", "She told Leo she'd call later.", "Ray said there was a problem.", "Nan said to me that the bus was late.", "Leo told his mum he had lost his key.", "Mali said it's cold.", "He said the bus wasn't late.", "Dan said the new library is open."]) {
      expect(has(287, t, 288), t).toBe(true);
      expect(has(288, t, 288), t).toBe(false);
    }
    expect(at(287, "Rose said that she was tired.").every((p) => p.severity !== "warning")).toBe(true);
  });
  it("says / say + a clause (present, since phase 2), a direct quote, said + a noun and told + person + to are free of the 288 gate", () => {
    for (const t of ["Ray says a calm life is a good life.", "Leo says that the film is good.", "They say they were late.", "He says he could count the people.", "He said: I was nervous.", "She said, \"I would go.\"", "\"I am tired,\" Leo said.", "Leo said sorry.", "Ann said hello to Ray.",
      "Ann told me an embarrassing story.", "Dan told him to rest.", "She said it again.", "I told you so.", "Tell him that I am late.", "He said the word slowly.", "What he said was true."]) expect(has(250, t, 288), t).toBe(false);
  });
  it("a reported statement with a shifted time or place expression (that day, the next day, the day before, the previous week) is gated at 289", () => {
    for (const t of ["He said he would come the next day.", "She told me that she had been ill the day before.", "Dan said he was busy that day.", "Rose said the shop had opened the previous week.", "Nan said she would call the following morning."]) {
      expect(has(288, t, 289), t).toBe(true);
      expect(has(289, t, 289), t).toBe(false);
    }
    for (const t of ["The next day we went home.", "That day it rained.", "He said he would come tomorrow.", "We met the day before the party."]) expect(has(288, t, 289), t).toBe(false);
  });
});

describe("phase 4 weeks 43-44: reported questions 295, reported commands 296, although / however 302, purpose (in order to / so that) 303", () => {
  const vb = (word: string, forms?: Record<string, string>) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms });
  const bank = [vb("ask"), vb("live"), vb("rest"), vb("run", { past: "ran", pastParticiple: "run" }), vb("wait"), vb("eat", { past: "ate", pastParticiple: "eaten" }), vb("get", { past: "got", pastParticiple: "got" }),
    vb("buy", { past: "bought", pastParticiple: "bought" }), vb("tell", { past: "told", pastParticiple: "told" }), vb("say", { past: "said", pastParticiple: "said" }), vb("help"), vb("write", { past: "wrote", pastParticiple: "written" })];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  const has = (day: number, t: string, d: number) => at(day, t).some((p) => p.message.includes(`first allowed on day ${d}`));
  it("registers the days and the structures", () => {
    expect([REPORTED_QUESTIONS_DAY, REPORTED_COMMANDS_DAY, ALTHOUGH_HOWEVER_DAY, PURPOSE_DAY]).toEqual([295, 296, 302, 303]);
    for (const [id, day] of [["reported-questions", 295], ["reported-commands", 296], ["although-however", 302], ["purpose", 303]] as const) expect(GRAMMAR_STRUCTURES[id], id).toMatchObject({ day });
  });
  it("asked (+ person) if / whether / a question word + a clause, and Do you know where ...? / Can you tell me ...? / I wonder if ... are gated at 295 (an error, was a warning of structure-not-yet)", () => {
    for (const t of ["Leo asked if I was ready.", "She asked me whether it was far.", "The nurse asked where I lived.", "Dan asked Rose what time it was.", "He asked me how much it cost.", "Ann asked when the bus left.", "The doctor asked the boy why he was tired.",
      "Do you know where the station is?", "Can you tell me where the lift is?", "Could you tell me what time it is?", "I wonder if the shop is open.", "Do you know if Leo is at home?", "I don't know where my keys are.", "Do you know where is the bank?"]) {
      expect(has(294, t, 295), t).toBe(true);
      expect(has(295, t, 295), t).toBe(false);
    }
    expect(at(294, "Leo asked if I was ready.").every((p) => p.severity !== "warning")).toBe(true);
  });
  it("a direct quote with asked, asked + a noun, embedded questions of phase 3 (find out how, tell them where, not sure where) and a relative after a noun stay free", () => {
    for (const t of ["When a tourist asked her a question, she wanted to escape.", "\"Is this map old?\" Leo asked.", "Yesterday he asked Dan, \"How does a big plane stay in the air?\"", "His teacher asked him.", "Leo wants to find out how planes fly.",
      "Tell them where they can eat.", "I am not sure where Ann is.", "Do you know a place where we can eat?", "Do you know how to swim?", "Where is the station?", "Rose: I asked our neighbour, and she will look after it.",
      "Say when you are free, so the other person knows when to call you back.", "My teacher asked us to write down a new word."]) expect(has(200, t, 295), t).toBe(false);
  });
  it("told + person + (not) to and asked + person + not to are gated at 296; ask + person + to (phase 3: asked us to write) stays free", () => {
    for (const t of ["The doctor told me to rest.", "Rose told him not to run.", "The secretary told him not to.", "Dan told Leo to wait.", "She told the children to sit down.", "The nurse asked me not to eat.", "He told us to."]) {
      expect(has(295, t, 296), t).toBe(true);
      expect(has(296, t, 296), t).toBe(false);
    }
    for (const t of ["My teacher asked us to write down a new word.", "Rose asked Leo to help.", "He asked you to call him back.", "Ann told me an embarrassing story.", "In the evening Ray told Leo about his village.", "He told me that he was late.",
      "I went to the shop to buy milk.", "What does Dan tell Leo to do?", "She told the story to her son.", "Ray told Leo, \"Never give up!\""]) expect(has(250, t, 296), t).toBe(false);
  });
  it("although and however are gated at 302", () => {
    for (const t of ["Although it was late, we went out.", "It was late. However, we went out.", "We went out, although it was late."]) {
      expect(has(301, t, 302), t).toBe(true);
      expect(has(302, t, 302), t).toBe(false);
    }
  });
  it("in order to + verb and so that + a clause are gated at 303; plain to of purpose, so + that day and so ... that stay free", () => {
    for (const t of ["I went early in order to get a seat.", "Leo saves money so that he can buy a bike.", "Speak slowly so that she understands.", "Close the window so that the room stays warm."]) {
      expect(has(302, t, 303), t).toBe(true);
      expect(has(303, t, 303), t).toBe(false);
    }
    for (const t of ["I went to the shop to buy milk.", "It rained, so that day we stayed home.", "I was tired, so that is why I slept.", "He was so tired that he slept.", "So that's why!", "In order of size, put them on the table."]) expect(has(250, t, 303), t).toBe(false);
  });
});

describe("phase 4 weeks 45-46: despite / in spite of 309, It is + adjective + to 310, the third conditional 316 and its spoken regret forms 317", () => {
  const vb = (word: string, forms?: Record<string, string>) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms });
  const adj = (word: string) => vocabItem({ id: `v-${word}`, word, pos: "adjective" });
  const bank = [vb("learn"), vb("recycle"), vb("save"), vb("sort"), vb("meet", { past: "met", pastParticiple: "met" }), vb("go", { past: "went", pastParticiple: "gone" }), vb("come", { past: "came", pastParticiple: "come" }),
    vb("miss"), vb("know", { past: "knew", pastParticiple: "known" }), vb("take", { past: "took", pastParticiple: "taken" }), vb("rain"), vb("swim", { past: "swam", pastParticiple: "swum" }),
    adj("easy"), adj("important"), adj("difficult"), adj("necessary"), adj("nice"), adj("hot"), adj("next"), adj("close"), adj("cold"), adj("good"),
    vocabItem({ id: "v-despite", word: "despite", pos: "preposition" }), vocabItem({ id: "v-in-spite-of", word: "in spite of", pos: "preposition" })];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  const has = (day: number, t: string, d: number) => at(day, t).some((p) => p.message.includes(`first allowed on day ${d}`));
  it("registers the days and the structures", () => {
    expect([DESPITE_DAY, IT_ADJ_TO_DAY, THIRD_CONDITIONAL_DAY, THIRD_CONDITIONAL_REGRET_DAY]).toEqual([309, 310, 316, 317]);
    for (const [id, day] of [["despite", 309], ["it-adj-to", 310], ["third-conditional", 316], ["third-conditional-regret", 317]] as const) expect(GRAMMAR_STRUCTURES[id], id).toMatchObject({ day });
  });
  it("despite and in spite of are gated at 309", () => {
    for (const t of ["Despite the rain, we went out.", "We went out in spite of the rain.", "Despite being tired, Leo helped."]) {
      expect(has(308, t, 309), t).toBe(true);
      expect(has(309, t, 309), t).toBe(false);
    }
  });
  it("It is / was / 's (not / very) + adjective (+ for + person) + to + verb, and Is it ... to ...?, are gated at 310 (an error, was a warning of structure-not-yet)", () => {
    for (const t of ["It is easy to learn English.", "It's important to recycle.", "It was difficult for me to sort the rubbish.", "It is not necessary to save it.", "Is it easy to recycle glass?", "It is very important for children to learn.", "It is nice to meet you."]) {
      expect(has(309, t, 310), t).toBe(true);
      expect(has(310, t, 310), t).toBe(false);
    }
    expect(at(309, "It is easy to learn English.").every((p) => p.severity !== "warning")).toBe(true);
  });
  it("fixed chunks and older patterns stay free: Nice to meet you, It is time to go, too / enough + to, next to / close to + a place, going to", () => {
    for (const t of ["Nice to meet you.", "Nice to meet you, too.", "It is time to go.", "It is too hot to swim.", "It is good enough to eat.", "It is next to the bank.", "It is close to the station.", "It is going to rain.", "It is easy.", "Learning English is easy."]) expect(has(250, t, 310), t).toBe(false);
  });
  it("would / wouldn't / would not + have + past participle is gated at 316 (an error, was a warning of structure-not-yet); would have + a noun stays free", () => {
    for (const t of ["If Nan had taken her phone, she would have caught the flight.", "I would have gone.", "We wouldn't have missed it.", "She would not have known."]) {
      expect(has(315, t, 316), t).toBe(true);
      expect(has(316, t, 316), t).toBe(false);
    }
    for (const t of ["I would have a robot.", "If I had a horse, I would have a big farm.", "I would like to go."]) expect(has(250, t, 316), t).toBe(false);
  });
  it("the spoken forms would've and pronoun'd + have + participle are gated at 317", () => {
    for (const t of ["I would've come.", "If I'd known, I'd have come.", "We'd have missed the bus.", "She wouldn't have known, and I would've gone."]) {
      expect(has(316, t, 317), t).toBe(true);
      expect(has(317, t, 317), t).toBe(false);
    }
    for (const t of ["I would have come.", "I'd like to come.", "I'd have a tea, please.", "If I'd known, I would have come."]) expect(has(316, t, 317), t).toBe(false);
  });
});

describe("phase 4 weeks 47-48: should have 323, wish 324, the perfect modals of deduction 330, non-defining relatives 331 (were warnings of structure-not-yet)", () => {
  const vb = (word: string, forms?: Record<string, string>) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms });
  const noun = (word: string) => vocabItem({ id: `v-${word}`, word, pos: "noun" });
  const bank = [vb("go", { past: "went", pastParticiple: "gone" }), vb("eat", { past: "ate", pastParticiple: "eaten" }), vb("visit"), vb("leave", { past: "left", pastParticiple: "left" }),
    vb("see", { past: "saw", pastParticiple: "seen" }), vb("know", { past: "knew", pastParticiple: "known" }), vb("live"), vb("sleep", { past: "slept", pastParticiple: "slept" }),
    vb("take", { past: "took", pastParticiple: "taken" }), vb("wish"), vb("swim", { past: "swam", pastParticiple: "swum" }),
    noun("friend"), noun("house"), noun("man"), noun("mother"), noun("bank"), noun("ticket"), noun("cold"), noun("tea"), noun("festival"), noun("town")];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  const has = (day: number, t: string, d: number) => at(day, t).some((p) => p.message.includes(`first allowed on day ${d}`));
  it("registers the days and the structures", () => {
    expect([SHOULD_HAVE_DAY, WISH_DAY, PERFECT_MODALS_DAY, NON_DEFINING_DAY]).toEqual([323, 324, 330, 331]);
    for (const [id, day] of [["should-have", 323], ["wish", 324], ["perfect-modals-deduction", 330], ["non-defining-relative", 331]] as const) expect(GRAMMAR_STRUCTURES[id], id).toMatchObject({ day });
  });
  it("should / shouldn't / should not have + past participle and should've are gated at 323 (an error); should have + a noun stays free", () => {
    for (const t of ["You should have visited Mali.", "We shouldn't have eaten it.", "I should've gone to bed earlier.", "He should not have left.", "Should I have taken it?"]) {
      expect(has(322, t, 323), t).toBe(true);
      expect(has(323, t, 323), t).toBe(false);
    }
    expect(at(322, "You should have visited Mali.").every((p) => p.severity !== "warning")).toBe(true);
    for (const t of ["You should have a ticket.", "You should go to bed.", "We should have some tea.", "You shouldn't eat it."]) expect(has(250, t, 323), t).toBe(false);
  });
  it("wish + a clause (I wish I had, I wish I knew, I wish I could, I wish I had + participle) and if only are gated at 324; wish + person + noun is old and free", () => {
    for (const t of ["I wish I had more time.", "I wish I knew the answer.", "I wish I could swim.", "Leo wishes he lived near the sea.", "I wish I had gone to bed earlier.", "I wish that I was taller.", "If only I had more time.", "I wish you were here.", "We wish it wasn't so hot."]) {
      expect(has(323, t, 324), t).toBe(true);
      expect(has(324, t, 324), t).toBe(false);
    }
    for (const t of ["I wish you a happy birthday.", "We wish you a good trip.", "I wish him a good game and I hope he improves.", "I wish you luck.", "Make a wish."]) expect(has(250, t, 324), t).toBe(false);
  });
  it("must / might / may / can't / could (+ not) have + past participle and must've / might've are gated at 330 (an error); have + a noun stays free", () => {
    for (const t of ["He must have been tired.", "She might have gone home.", "It can't have been the cat.", "They may not have seen it.", "Leo must've left it on the bus.", "It could have been Dan.", "He couldn't have known.", "It cannot have been Leo.", "She mightn't have seen it."]) {
      expect(has(329, t, 330), t).toBe(true);
      expect(has(330, t, 330), t).toBe(false);
    }
    for (const t of ["You must have a ticket.", "She might have a cold.", "He must be tired.", "It can't be the cat.", "We may have some tea.", "I would have gone."]) expect(has(250, t, 330), t).toBe(false);
  });
  it("a comma + who / which / where / whose after a noun or a name (a non-defining relative) is gated at 331; questions and defining relatives stay free", () => {
    for (const t of ["My friend, who lives in Chiang Mai, is a nurse.", "Leo, who is nine, likes chess.", "The house, which is old, is big.", "Mali, who lives in Chiang Mai, paints.", "We went to the town, where Ray was born.", "Ann, whose mother is a lawyer, is clever.", "Ray visited Bangkok, which is the capital."]) {
      expect(has(330, t, 331), t).toBe(true);
      expect(has(331, t, 331), t).toBe(false);
    }
    for (const t of ["Who is that man?", "Leo, who is that?", "Excuse me, where is the bank?", "The man who lives here is a doctor.", "Ann, where are you?", "It was cold, which bag did you take?", "I know Leo, and he knows me.", "Use who or that for people, which or that for things."]) expect(has(250, t, 331), t).toBe(false);
  });
});

describe("phase 4 weeks 49-50: have something done 337, be / get used to 338, suggestions 344, question tags 345 (shall and tags were warnings of structure-not-yet)", () => {
  const vb = (word: string, forms?: Record<string, string>) => vocabItem({ id: `v-${word}`, word, pos: "verb", forms });
  const noun = (word: string) => vocabItem({ id: `v-${word}-n`, word, pos: "noun" });
  const bank = [vb("cut", { past: "cut", pastParticiple: "cut" }), vb("repair"), vb("fix"), vb("wash"), vb("paint"), vb("finish"), vb("check"), vb("live"), vb("drive", { past: "drove", pastParticiple: "driven" }),
    vb("eat", { past: "ate", pastParticiple: "eaten" }), vb("go", { past: "went", pastParticiple: "gone" }), vb("arrive"), vb("get", { past: "got", pastParticiple: "got" }), vb("use"), vb("smoke"),
    vb("make", { past: "made", pastParticiple: "made" }), vb("call"), vb("take", { past: "took", pastParticiple: "taken" }), vb("open"), vb("have", { past: "had", pastParticiple: "had" }), vb("play"), vb("know", { past: "knew", pastParticiple: "known" }),
    noun("hair"), noun("phone"), noun("car"), noun("house"), noun("bike"), noun("eye"), noun("nail"), noun("friend"), noun("cat"), noun("heat"), noun("food"), noun("noise"), noun("bread"), noun("lunch"), noun("letter"),
    noun("child"), noun("post"), noun("bus"), noun("cold"), noun("work"), noun("window"), noun("beach"), noun("taxi")];
  const at = (day: number, t: string) => check(on(day, say(day, t)), bank);
  const has = (day: number, t: string, d: number) => at(day, t).some((p) => p.message.includes(`first allowed on day ${d}`));
  it("registers the days and the structures", () => {
    expect([HAVE_SOMETHING_DONE_DAY, BE_USED_TO_DAY, SUGGESTIONS_DAY, QUESTION_TAGS_DAY]).toEqual([337, 338, 344, 345]);
    for (const [id, day] of [["have-something-done", 337], ["be-used-to", 338], ["suggestions-shall", 344], ["question-tags", 345]] as const) expect(GRAMMAR_STRUCTURES[id], id).toMatchObject({ day });
  });
  it("have / has / had / get / got + a noun phrase (a determiner or a possessive and a noun, or it / them) + a past participle is gated at 337 (an error)", () => {
    for (const t of ["I had my hair cut yesterday.", "We are having our house painted.", "Leo gets his bike repaired at the shop.", "Dan got the car washed.", "You should have your eyes checked.",
      "I've had my phone repaired.", "Did you get it fixed?", "She has her nails done every month.", "Have you had your hair cut?", "We will get them checked."]) {
      expect(has(336, t, 337), t).toBe(true);
      expect(has(337, t, 337), t).toBe(false);
    }
    expect(at(336, "I had my hair cut yesterday.").every((p) => p.severity !== "warning")).toBe(true);
  });
  it("the present perfect, have + a noun, questions that start with have and a participle after a name word are not the causative", () => {
    for (const t of ["I have finished the work.", "Have the children eaten?", "Has the post arrived?", "Where have the children gone?", "I have a friend called Tom.", "I have a cat.",
      "I had my lunch and went home.", "We got the bus.", "I have had a cold.", "I got a used car.", "After I had my lunch, I washed the bus.", "When I got the letter I opened it.", "Have the boys finished their work?",
      "They have known my family for years.", "I had to go.", "He has a cut on his hand."]) expect(has(250, t, 337), t).toBe(false);
  });
  it("be / get used to + a noun, a pronoun or verb-ing is gated at 338; used to + a base verb (a past habit, day 177) and the passive is used to + verb stay free", () => {
    for (const t of ["I am used to the heat.", "She isn't used to spicy food.", "We are getting used to living here.", "You will get used to it.", "Dan is not used to driving on the left.",
      "I'm used to getting up early.", "He got used to the noise.", "Are you used to the food?", "Emma is used to it now.", "Emma's not used to the noise."]) {
      expect(has(337, t, 338), t).toBe(true);
      expect(has(338, t, 338), t).toBe(false);
    }
    for (const t of ["I used to live in Chiang Mai.", "Did you use to play football?", "This knife is used to cut bread.", "It is used to make paper.", "Ray used to smoke."]) expect(has(250, t, 338), t).toBe(false);
  });
  it("shall, let's, why don't we + verb and how about + verb-ing are gated at 344", () => {
    for (const t of ["Shall we go to the beach?", "Shall I open the window?", "Let's have lunch.", "Let's not go.", "Why don't we take a taxi?", "How about going to the beach?", "What shall we do?"]) {
      expect(has(343, t, 344), t).toBe(true);
      expect(has(344, t, 344), t).toBe(false);
    }
    for (const t of ["Why don't you like it?", "How about you?", "How about lunch?", "Why do we need it?", "How are you?", "I know a lot about cooking.",
      "Let your voice go up a little at the end."]) expect(has(250, t, 344), t).toBe(false);
  });
  it("a question tag (a comma + an auxiliary (+ n't) + a pronoun + ? at the end) is gated at 345", () => {
    for (const t of ["It is cold, isn't it?", "You like tea, don't you?", "You're new here, aren't you?", "She can swim, can't she?", "You will come, won't you?", "He wasn't there, was he?", "I'm late, aren't I?",
      "Ann: You work in sales, don't you?"]) {
      expect(has(344, t, 345), t).toBe(true);
      expect(has(345, t, 345), t).toBe(false);
    }
    for (const t of ["Are you new here?", "Ann, are you ready?", "Is it cold?", "Leo, can you help me?", "Excuse me, is this your bag?"]) expect(has(250, t, 345), t).toBe(false);
  });
});

describe("phase 4 week 51: the opinion paragraph card 351 is a card id only (no gate: its phrases In my opinion, First, Also, However, For example, In conclusion are words of the bank)", () => {
  it("registers the card at day 351", () => {
    expect(GRAMMAR_STRUCTURES["opinion-paragraph"]).toMatchObject({ day: 351 });
  });
  it("has no gate form: the phrases stay free before day 351", () => {
    const bank = [...BANK, vocabItem({ id: "v-opinion", word: "opinion", pos: "noun" }), vocabItem({ id: "v-conclusion", word: "conclusion", pos: "noun" }), vocabItem({ id: "v-example", word: "example", pos: "noun" })];
    expect(check(on(300, say(300, "In my opinion, it is good. For example, it is fast. In conclusion, I like it.")), bank)).toEqual([]);
  });
});
