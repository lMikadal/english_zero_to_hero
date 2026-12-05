// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkClauseOrderAccept, checkConditionalForm, checkUnlessIfNotAccept, checkZeroWhenAccept } from "./conditional-form";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const vb = (word: string) => vocabItem({ id: `v-${word}`, word, pos: "verb" });
const BANK = [vb("rain"), vb("arrive"), vb("call"), vb("eat"), vb("finish"), vb("stay"), vb("hurry"), vb("cook"), vb("fall"), vb("ride"), vb("go"), vb("wash")];
const ctxOf = (ex: Exercise) => buildContext(data([lessonFile(197, [], [ex])], [vocabFile(BANK)]));
const say = (text: string): Exercise => ({ id: exId(197, "speak"), type: "repeat_after_me", instruction, text });
const tr = (accept: string[], th = "ประโยค"): Exercise => ({ id: exId(197, "write"), type: "translate_th_en", instruction, th, accept });
const arrange = (answer: string, accept?: string[]): Exercise => ({ id: exId(197, "write", 2), type: "arrange_words", instruction, words: answer.split(" "), answer, ...(accept ? { accept } : {}) });
const form = (t: string) => checkConditionalForm(ctxOf(say(t))).map((p) => `${p.rule}:${p.severity ?? "error"}`);

describe("conditional-form (error): will in the if / time clause, and unless + not", () => {
  it("flags will / won't / 'll right after if, unless, when, before, after, until, as soon as + subject", () => {
    for (const t of ["If it will rain, I will stay home.", "I will stay home if it will rain.", "I will call you when I will arrive.", "When I'll arrive, I'll call you.", "I will wash my hands before I will eat.",
      "After he will finish school, he will play.", "We will go unless it will rain.", "If Leo won't come, we will go.", "Wait until the bus will arrive.", "If the bus will come, we will go."]) expect(form(t), t).toEqual(["conditional-form:error"]);
  });
  it("is quiet on the correct forms, on questions with when, on indirect questions and on a zero conditional with will for a general fact", () => {
    for (const t of ["If it rains, I will stay home.", "I will call you when I arrive.", "When will you arrive?", "I do not know when he will arrive.", "Tell me when you will come.", "I do not know if he will come.", "Ask Leo if he will play.",
      "If you heat ice, it melts.", "If you heat ice, it will melt.", "Before lunch we will play.", "After school I will call you.", "We will go unless it rains.", "Will you call me when you arrive?"]) expect(form(t), t).toEqual([]);
  });
  it("flags a negative inside the unless clause (a double negative), not a negative in the main clause", () => {
    for (const t of ["We will go unless it does not rain.", "Unless you don't hurry, you will be late.", "I won't go unless you never call.", "Unless it doesn't rain we will go."]) expect(form(t), t).toEqual(["conditional-form:error"]);
    for (const t of ["We will not go unless it stops.", "Unless you hurry, you will not catch the bus.", "Unless it rains we will not stay home.", "You can't go unless you finish.", "Unless Leo arrives Dan will not cook."]) expect(form(t), t).toEqual([]);
  });
  it("does not read a grammar card (it shows the mistake on purpose)", () => {
    const card: Exercise = { id: exId(197, "listen"), type: "grammar_note", instruction, titleTh: "ก", bodyTh: "ข", examples: [{ en: "If it will rain, I will stay home.", th: "ค" }], structures: ["first-conditional"] };
    expect(checkConditionalForm(ctxOf(card))).toEqual([]);
  });
});

describe("clause-order-accept (error): a typed answer with an if / unless / when / before / after / while clause accepts both clause orders", () => {
  const run = (ex: Exercise) => checkClauseOrderAccept(ctxOf(ex));
  it("asks for the fronted clause when only the main-clause-first order is accepted, and the other way round", () => {
    const a = run(tr(["I will call you when I arrive"]));
    expect(a.map((p) => p.rule)).toEqual(["clause-order-accept"]);
    expect(a[0].message).toContain("When I arrive, I will call you");
    const b = run(tr(["If it rains, I will stay home"]));
    expect(b).toHaveLength(1);
    expect(b[0].message).toContain("I will stay home if it rains");
    expect(run(arrange("I was cooking when the phone rang"))).toHaveLength(1);
    expect(run(tr(["I wash my hands before I eat"]))).toHaveLength(1);
    expect(run(tr(["We will go unless it rains", "We will go if it does not rain", "If it does not rain, we will go"]))).toHaveLength(1);
  });
  it("is quiet when both orders are accepted (with or without the comma, contracted or not, with the name and the pronoun swapped)", () => {
    for (const ex of [tr(["I will call you when I arrive", "When I arrive, I will call you"]), tr(["If it rains, I'll stay home", "I will stay home if it rains"]), tr(["I'll call you when I arrive", "When I arrive I will call you"]),
      arrange("I was cooking when the phone rang", ["When the phone rang I was cooking"]), tr(["Leo was riding his bike when he fell", "When Leo fell he was riding his bike"]),
      tr(["Leo was riding his bike when he fell", "When he fell Leo was riding his bike"]), tr(["If Leo is late, he runs", "Leo runs if he is late"]),
      tr(["If you heat ice, it melts", "Ice melts if you heat it"]), arrange("Water boils if you heat it", ["If you heat water it boils"]), tr(["A plant dies if it has no water", "If a plant has no water, it dies"]),
      tr(["If you respect people, they respect you", "People respect you if you respect them"])]) expect(run(ex), JSON.stringify(ex)).toEqual([]);
  });
  it("reads a contracted pronoun ('s, 're) in the main clause as pronoun + verb, so the name can take its place (never asks for \"He's tired if Leo …\")", () => {
    expect(run(tr(["If Leo goes to bed late, he's tired", "Leo's tired if he goes to bed late"]))).toEqual([]);
    expect(run(tr(["When Ann and Leo are late, they're sorry", "Ann and Leo are sorry when they are late"]))).toEqual([]);
    const lone = run(tr(["If Leo goes to bed late, he's tired"]));
    expect(lone).toHaveLength(1);
    expect(lone[0].message).not.toContain("\"He's tired if Leo");
  });
  it("is quiet on what is not one reversible clause pair", () => {
    for (const a of ["I do not know when he arrives", "When will you arrive", "I brush my teeth before bed", "Leo was playing football when he slipped, so he has a bruise", "What do you do after school", "Tell me if you are tired", "I look after my sister", "Call me when you arrive because I worry"]) expect(run(tr([a])), a).toEqual([]);
  });
});

describe("clause-order-accept never demands unnatural English: a pronoun pointing forward, a leading time phrase pushed to the end", () => {
  const run = (ex: Exercise) => checkClauseOrderAccept(ctxOf(ex));
  const first = (ex: Exercise) => run(ex).map((p) => /a learner who types "([^"]+)"/.exec(p.message)?.[1]);
  it("never demands a fronted clause whose pronoun (one, it, this, that) points forward to a noun of the main clause; demands the noun first, the pronoun after", () => {
    const horse = tr(["I'd ride a horse to school if I had one"]);
    expect(first(horse)).toEqual(["If I had a horse, I would ride it to school"]);
    expect(run(horse)[0].message).not.toContain("If I had one");
    for (const ex of [tr(["I'd ride a horse to school if I had one", "If I had a horse, I'd ride it to school"]), tr(["I would ride a horse to school if I had one", "If I had a horse, I would ride it to school"]),
      tr(["I will fix my bike if it breaks", "If my bike breaks, I will fix it"]), tr(["I will take an umbrella if it rains", "If it rains, I will take an umbrella"]), tr(["We will buy the cake if it is cheap", "If the cake is cheap, we will buy it"])]) expect(run(ex), JSON.stringify(ex)).toEqual([]);
    // "If I had one, I would ride a horse" is not the same sentence: accepting it does not silence the rule
    expect(first(tr(["I would ride a horse to school if I had one", "If I had one, I would ride a horse to school"]))).toEqual(["If I had a horse, I would ride it to school"]);
    // a non-weather "it" may mean something else than the main clause's noun: the plain reversal is suggested, the noun-first form also counts
    expect(first(tr(["I will fix my bike if it breaks"]))).toEqual(["If it breaks, I will fix my bike"]);
    expect(first(tr(["I will take an umbrella if it rains"]))).toEqual(["If it rains, I will take an umbrella"]);
  });
  it("keeps a leading time or place phrase at the front of the reversed sentence, never at the end", () => {
    expect(first(tr(["Last night the old boat had sunk before the officers arrived"]))).toEqual(["Last night, before the officers arrived, the old boat had sunk"]);
    expect(first(tr(["Last night, before the officers arrived, the old boat had sunk"]))).toEqual(["Last night the old boat had sunk before the officers arrived"]);
    expect(first(tr(["Yesterday I was cooking when the phone rang"]))).toEqual(["Yesterday, when the phone rang, I was cooking"]);
    expect(first(tr(["In the morning, when I wake up, I drink water"]))).toEqual(["In the morning I drink water when I wake up"]);
    for (const ex of [tr(["Last night the old boat had sunk before the officers arrived", "Last night before the officers arrived the old boat had sunk", "Last night, before the officers arrived, the old boat had sunk"]),
      tr(["At night I read if I am not tired", "At night, if I am not tired, I read"]), tr(["Then he called me when he arrived", "Then, when he arrived, he called me"])]) expect(run(ex), JSON.stringify(ex)).toEqual([]);
    for (const m of run(tr(["Last night before the officers arrived the old boat had sunk", "On Monday I will call you if it rains"])).map((p) => p.message)) expect(m).not.toMatch(/, (?:last night|on monday)"/i);
  });
});

describe("clause-order-accept regressions from the PR review: no suggestion that changes the meaning", () => {
  const run = (ex: Exercise) => checkClauseOrderAccept(ctxOf(ex));
  const first = (ex: Exercise) => run(ex).map((p) => /a learner who types "([^"]+)"/.exec(p.message)?.[1]);
  it("a non-weather \"it\" keeps the plain reversal first (it may not mean the main clause's noun)", () => {
    expect(first(tr(["I will call a doctor if it hurts"]))).toEqual(["If it hurts, I will call a doctor"]);
    expect(first(tr(["I will tell my teacher if it happens again"]))).toEqual(["If it happens again, I will tell my teacher"]);
    expect(first(tr(["I will close the window if it is noisy"]))).toEqual(["If it is noisy, I will close the window"]);
    expect(first(tr(["We play a game when it is Friday"]))).toEqual(["When it is Friday, we play a game"]);
    expect(first(tr(["Mum gets angry when it happens"]))).toEqual(["When it happens, mum gets angry"]); // the grader ignores case
    expect(first(tr(["I will give you my pen if you need it"]))).toEqual(["If you need it, I will give you my pen"]);
    for (const m of run(tr(["I can lend you my bike if you need one"])).map((p) => p.message)) expect(m).not.toContain("lend you it");
  });
  it("a this / that inside a reported clause is not a pronoun for the main clause's noun", () => {
    expect(run(tr(["We can take the bus if Leo says that is OK", "If Leo says that is OK, we can take the bus"]))).toEqual([]);
  });
  it("a time phrase that is the subject is not a leading phrase", () => {
    expect(first(tr(["This morning was cold when I woke up"]))).toEqual(["When I woke up, this morning was cold"]);
    expect(first(tr(["Tomorrow will be sunny if the wind stops"]))).toEqual(["If the wind stops, tomorrow will be sunny"]);
    expect(first(tr(["Yesterday everyone had left the shop when the firefighters arrived"]))).toEqual(["Yesterday, when the firefighters arrived, everyone had left the shop"]);
  });
});

describe("unless-if-not-accept (error): a translation that accepts unless also accepts if ... not", () => {
  const run = (accept: string[]) => checkUnlessIfNotAccept(ctxOf(tr(accept))).map((p) => p.rule);
  it("asks for the if ... not answer", () => {
    expect(run(["We will go unless it rains", "Unless it rains, we will go"])).toEqual(["unless-if-not-accept"]);
    expect(run(["We will go unless it rains", "We will go if it does not rain"])).toEqual([]);
    expect(run(["We will go unless it rains", "We'll go if it doesn't rain"])).toEqual([]);
    expect(run(["If it rains, we will stay home"])).toEqual([]);
  });
});

describe("zero-when-accept (error): Thai ถ้า ... ก็ ... with an If + present, present model answer also accepts When in both orders", () => {
  const run = (th: string, accept: string[]) => checkZeroWhenAccept(ctxOf(tr(accept, th))).map((p) => p.rule);
  const TH = "ถ้าพืชไม่มีน้ำ มันก็ตาย";
  it("asks for the When answers", () => {
    expect(run(TH, ["If a plant has no water, it dies", "A plant dies if it has no water"])).toEqual(["zero-when-accept"]);
    expect(run(TH, ["If a plant has no water, it dies", "A plant dies if it has no water", "When a plant has no water, it dies"])).toEqual(["zero-when-accept"]);
    expect(run(TH, ["If a plant has no water, it dies", "A plant dies if it has no water", "When a plant has no water, it dies", "A plant dies when it has no water"])).toEqual([]);
  });
  it("is quiet for a first conditional (will), an imperative Thai without ก็, and a model that is not If-first", () => {
    expect(run("ถ้าฝนตก ฉันก็จะอยู่บ้าน", ["If it rains, I will stay home", "I will stay home if it rains"])).toEqual([]);
    expect(run("ถ้าฝนตก ฉันจะอยู่บ้าน", ["If it rains, I stay home"])).toEqual([]);
    expect(run(TH, ["A plant dies without water"])).toEqual([]);
  });
});


describe("clause-order-accept (week 43): a reported question with a person and a time word before if / when is not a condition", () => {
  const run = (ex: Exercise) => checkClauseOrderAccept(ctxOf(ex));
  it("is quiet on asked (+ person / the nurse) + yesterday / last week + if / when", () => {
    for (const a of ["The receptionist asked me yesterday if I had an appointment", "The receptionist asked yesterday if I had an appointment", "The doctor asked me last week when the pain started", "The nurse asked Ray yesterday if he was tired", "The manager asked the nurse today if she could work"]) expect(run(tr([a])), a).toEqual([]);
  });
  it("still asks for the other order of a real condition after a time word", () => {
    expect(run(tr(["I will stay home tomorrow if it rains"]))).toHaveLength(1);
  });
});

describe("clause-order-accept (week 44): an although clause is reversible too (Although it was late, we went out / We went out although it was late)", () => {
  const run = (ex: Exercise) => checkClauseOrderAccept(ctxOf(ex));
  it("asks for the other order of an although clause, and is quiet when both are accepted", () => {
    const a = run(tr(["We went out although it was late"]));
    expect(a).toHaveLength(1);
    expect(a[0].message).toContain("Although it was late, we went out");
    expect(run(tr(["Although it was raining, Leo played football"]))[0].message).toContain("Leo played football although it was raining");
    expect(run(tr(["We went out although it was late", "Although it was late, we went out"]))).toEqual([]);
  });
});

describe("clause-order-accept (week 45): a before / after clause inside a verb-ing subject is not reversed", () => {
  const run = (ex: Exercise) => checkClauseOrderAccept(ctxOf(ex));
  it("is quiet on Turning off the gas after you cook is essential (the clause is part of the subject)", () => {
    expect(run(tr(["Turning off the gas after you cook is essential"]))).toEqual([]);
    expect(run(tr(["Washing the bottles before you recycle them is important"]))).toEqual([]);
  });
  it("still reverses a plain sentence with an after clause", () => {
    expect(run(tr(["It is essential to turn off the gas after you cook"]))[0].message).toContain("After you cook, it is essential to turn off the gas");
  });
});

describe("clause-order-accept (week 46): the noun phrase that moves to the main clause is never a lone determiner", () => {
  const run = (ex: Exercise) => checkClauseOrderAccept(ctxOf(ex));
  it("does not suggest The would have ... if she officer ...", () => {
    const m = run(tr(["If the officer hadn't found the wallet, she would have had no money"])).map((p) => p.message).join(" ");
    expect(m).not.toContain("The would have");
    expect(m).toContain("She would have had no money if the officer hadn't found the wallet");
  });
});

describe("clause-order-accept (week 46): 'd before a past participle is had, not would", () => {
  const run = (ex: Exercise) => checkClauseOrderAccept(ctxOf(ex));
  it("reverses if she'd taken ... as if she had taken, never if she would taken", () => {
    const m = run(tr(["Nan wouldn't have missed the flight if she'd taken her phone"])).map((p) => p.message).join(" ");
    expect(m).not.toContain("would taken");
    expect(m).toContain("If she had taken her phone, Nan wouldn't have missed the flight");
    expect(run(tr(["Nan wouldn't have missed the flight if she'd taken her phone", "If she'd taken her phone, Nan wouldn't have missed the flight"]))).toEqual([]);
  });
});
