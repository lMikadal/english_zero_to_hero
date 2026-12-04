// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkHaveToForm, checkModalBase, checkModalDoSupport, checkWouldLikeForm } from "./modal-base";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const verbs = [...["swim", "go", "cook"].map((w) => vocabItem({ id: `v-${w}`, word: w, pos: "verb", forms: w === "go" ? { past: "went" } : undefined })), vocabItem({ id: "v-lesson", word: "lesson", forms: { plural: "lessons" } })];
const say = (text: string): Exercise => ({ id: exId(85, "speak"), type: "repeat_after_me", instruction, text });
const run = (ex: Exercise) => checkModalBase(buildContext(data([lessonFile(85, [], [ex])], [vocabFile(verbs)])));

describe("modal-base (error): after can / can't / could the verb is the base form", () => {
  it("flags can + to / -s / -ed / -ing / an irregular past, with or without a subject in between", () => {
    for (const t of ["I can to swim.", "She can swims.", "Can she swims?", "I can swimming.", "He can't went.", "We can cooked.", "She cannot cooks.", "Could you cooks?", "Leo can goes.", "She can also swims.", "I can't really to go.", "He can never cooked.", "I will went home.", "She will goes.", "We will to go.", "He won't went.", "I won't can swim.", "You will can go.", "Will she goes?"]) {
      const out = run(say(t));
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "modal-base" });
    }
  });
  it("is quiet for the base form, short answers and a following sentence", () => {
    for (const t of ["I can swim.", "She can't cook.", "Can he go?", "Yes, I can. We cooked.", "Leo can swim and Rose can cook.", "Can I have the menu?", "No, I can't. She swims every day.", "I will swim.", "She won't go.", "Will you swim?", "Yes, I will. We will cook.", "I'll go."]) expect(run(say(t)), t).toEqual([]);
  });
  it("reads every accepted answer", () => {
    const ex = { id: exId(85, "write"), type: "translate_th_en", instruction, th: "ก", accept: ["I can swim", "I can swims"] } as Exercise;
    expect(run(ex)).toHaveLength(1);
  });
});

const runWith = (fn: typeof checkModalBase, text: string) => fn(buildContext(data([lessonFile(113, [], [say(text)])], [vocabFile(verbs)])));

describe("modal-base: should / shouldn't / must / mustn't take the base form", () => {
  it("flags to, -s, -ed, -ing, the past and the invented forms", () => {
    for (const t of ["You should to go.", "He must goes.", "She shouldn't went.", "We must to swim.", "You musts swim.", "He shoulds go.", "You mustn't going.", "Should she goes?", "You should cooked.", "I must swimming.", "You should must go.", "He must should go."]) {
      const out = runWith(checkModalBase, t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "modal-base" });
    }
  });
  it("is quiet for the base form, be, short answers and questions with a wh-word", () => {
    for (const t of ["You should go.", "He must swim.", "She shouldn't cook.", "You mustn't go.", "Should I go?", "What should I do?", "You must be careful.", "You should always swim.", "Yes, you should. We cooked.", "Must we go?"]) expect(runWith(checkModalBase, t), t).toEqual([]);
  });
});

describe("modal-do-support (error): never do / does / did together with a modal", () => {
  it("flags don't must, doesn't should, Do I must ...?", () => {
    for (const t of ["I don't must go.", "She doesn't should go.", "Do I must go?", "Does he should swim?", "We didn't must go.", "He doesn't can swim.", "You do not should go."]) {
      const out = runWith(checkModalDoSupport, t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "modal-do-support" });
    }
  });
  it("is quiet for the ordinary uses", () => {
    for (const t of ["I must go.", "You mustn't go.", "Do you have to go?", "I don't have to go.", "Should I go?", "What should I do?", "I don't know what I should do.", "Do you think I should go?", "She doesn't know if she can swim."]) expect(runWith(checkModalDoSupport, t), t).toEqual([]);
  });
});

describe("have-to-form (error): has to with he / she / it / a name, have to with I / you / we / they", () => {
  it("flags the wrong agreement, does + has, and must / should + have to", () => {
    for (const t of ["He have to go.", "Rose have to cook.", "I has to go.", "They has to swim.", "Does she has to go?", "He doesn't has to go.", "You must have to go.", "She should have to swim.", "We don't has to go."]) {
      const out = runWith(checkHaveToForm, t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "have-to-form" });
    }
  });
  it("is quiet for the right forms, will have to and have + a noun", () => {
    for (const t of ["He has to go.", "Rose has to cook.", "I have to go.", "They have to swim.", "Does she have to go?", "He doesn't have to go.", "We don't have to go.", "I will have to go.", "She has a bag to carry.", "Dan always has to work.", "Leo and Dan have to go.", "What doesn't Leo have to do?", "Does Leo have to go?", "Why does Rose have to go?", "He ___ have to sweep.", "Do Leo and Rose have to go?", "What will Nan have to do?", "Nan will have to go.", "Leo won't have to wait.", "She will not have to go."]) expect(runWith(checkHaveToForm, t), t).toEqual([]);
  });
});

describe("modal-base: would takes the base form too", () => {
  it("flags would + to / -s / -ed / -ing / the past", () => {
    for (const t of ["She would goes.", "I would to go.", "He wouldn't went.", "We would swimming."]) {
      const out = runWith(checkModalBase, t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "modal-base" });
    }
  });
  it("is quiet for would like and would + base", () => {
    for (const t of ["I would like tea.", "Would you like tea?", "She would go.", "I wouldn't go.", "Yes, I would."]) expect(runWith(checkModalBase, t), t).toEqual([]);
  });
});

describe("would-like-form (error): would like + noun or to + verb, never would like + a bare verb, -ing or would likes", () => {
  it("flags would like go, would likes, would to like, would like swimming and I'd like go", () => {
    for (const t of ["I would like go.", "She would likes tea.", "I would to like tea.", "I would like swimming.", "I'd like go.", "Would you likes tea?", "He would liked tea.", "We'd like swim.", "I would like swimming every day.", "I'd like cooking for you.", "She would like dancing tomorrow."]) {
      const out = runWith(checkWouldLikeForm, t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "would-like-form" });
    }
  });
  it("is quiet for the right forms and for plain like", () => {
    for (const t of ["I would like to go.", "I would like some tea.", "Would you like a tea?", "Would you like to swim?", "I'd like to swim.", "I would like it.", "I don't like swimming.", "She likes tea.", "I would like you to go.", "I'd like tea.", "I would like cooking lessons.", "Yes, I would."]) expect(runWith(checkWouldLikeForm, t), t).toEqual([]);
  });
});

describe("modal-base: might / may / must take the base form, never be-forms (week 38)", () => {
  const run38 = (text: string) => checkModalBase(buildContext(data([lessonFile(260, [], [say(text)])], [vocabFile(verbs)])));
  it("flags to, -s, -ed and is / are after might / may / must", () => {
    for (const t of ["It might to rain.", "He might is at home.", "She may goes.", "It might cooked.", "He must is tired.", "They might are asleep.", "It may is the cat.", "He must to be tired.", "It can't to be true.", "He mights go."]) {
      const out = run38(t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "modal-base" });
    }
  });
  it("is quiet for the base form and the month May", () => {
    for (const t of ["It might rain.", "He may be at home.", "My birthday is in May.", "May is hot.", "In May we go to the beach.", "May I come in?", "It might not be the cat.", "He must be tired.", "The can is empty."]) expect(run38(t), t).toEqual([]);
  });
});

describe("modal-base: a list of modals is not two modals in a row (seen twice in week 38: scenario, hint and free_write prompts)", () => {
  const run38 = (text: string) => checkModalBase(buildContext(data([lessonFile(260, [], [say(text)])], [vocabFile(verbs)])));
  it("is quiet for modals separated by a comma, a slash or Thai text", () => {
    for (const t of ["Guess with must, might and can't.", "Make guesses with must, might / may and can't.", "What did you guess with must, might / may and can't?", "ใช้ might แล้วใช้ can't บอก", "Use will / would here."]) expect(run38(t), t).toEqual([]);
  });
  it("still flags two modals in a row", () => {
    for (const t of ["You will can go.", "He must should go.", "It might can be the cat."]) expect(run38(t), t).toHaveLength(1);
  });
});
