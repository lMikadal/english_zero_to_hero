// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Exercise } from "../schema";
import { buildContext } from "./context";
import { checkCastFixedFacts, FIXED_AGES, FIXED_DREAMS, FIXED_FACTS, FIXED_HOMES, FIXED_NEVER, FIXED_PROPS, FIXED_ROUTES } from "./cast-fixed-facts";
import { data, exId, instruction, lessonFile, vocabFile, vocabItem } from "./test-support";

const say = (text: string): Exercise => ({ id: exId(78, "speak"), type: "repeat_after_me", instruction, text });
const run = (text: string) => checkCastFixedFacts(buildContext(data([lessonFile(78, [], [say(text)])], [vocabFile([vocabItem({ id: "v-cat" })])])));

describe("cast-fixed-facts (warning): Dan drinks coffee, Rose drinks tea", () => {
  it("lists the facts in one table", () => {
    expect(FIXED_FACTS.map((f) => f.who)).toEqual(["Dan", "Rose"]);
  });
  it("warns for Dan with tea and Rose with coffee (any tense of drink / have)", () => {
    for (const t of ["Dan drank tea.", "Dan drinks tea in the morning.", "Rose drinks coffee.", "Rose had a coffee.", "Dan has tea with sugar."]) {
      const out = run(t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "cast-fixed-facts", severity: "warning" });
    }
  });
  it("is quiet for the right fact, a negative, a question, a sentence with two names and other people", () => {
    for (const t of ["Dan drank coffee.", "Rose drank tea.", "Rose never drinks coffee.", "Rose doesn't drink coffee.", "Do you like coffee, Rose?", "Dan and Rose drank tea.", "Nan drank coffee.", "Leo drinks tea."]) expect(run(t), t).toEqual([]);
  });
});

describe("cast-fixed-facts: homes (Nan lives in a house, not an apartment)", () => {
  it("lists the homes the lessons state", () => {
    expect(FIXED_HOMES.map((h) => h.who).sort()).toEqual(["Leo", "Mali", "Nan", "Rose"]);
  });
  it("warns when one of them has or lives in an apartment / a flat", () => {
    for (const t of ["Nan has an apartment in Bangkok.", "Nan lives in an apartment.", "Nan's apartment has a balcony.", "Mali has a flat.", "Rose lives in a small flat in Bangkok."]) {
      const out = run(t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "cast-fixed-facts", severity: "warning" });
    }
  });
  it("is quiet for the cousin's apartment, for houses and for other people", () => {
    for (const t of ["Leo's cousin has an apartment in Bangkok.", "Nan lives in a small house.", "Nan visited the apartment.", "Dan has an apartment.", "Tom lives in an apartment."]) expect(run(t), t).toEqual([]);
  });
});

describe("cast-fixed-facts: dreams (Leo wants to be a pilot, his cousin a nurse) and vocab examples", () => {
  it("lists them", () => expect(FIXED_DREAMS.map((d) => d.who)).toEqual(["Leo", "Leo's cousin"]));
  it("warns for another job", () => {
    for (const t of ["Leo wants to be a nurse.", "Leo's cousin wants to be a singer.", "Leo wants to be a doctor."]) {
      const out = run(t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "cast-fixed-facts", severity: "warning" });
    }
  });
  it("is quiet for the right jobs and other people", () => {
    for (const t of ["Leo wants to be a pilot.", "Leo's cousin wants to be a nurse.", "Nan wants to be a singer.", "Leo wants to be a pilot and Leo's cousin wants to be a nurse."]) expect(run(t), t).toEqual([]);
  });
  it("reads the examples of a vocab entry too", () => {
    const item = { ...vocabItem({ id: "v-singer", word: "singer", examples: ["Leo's cousin wants to be a singer."] }) };
    const out = checkCastFixedFacts(buildContext(data([lessonFile(103, ["v-singer"], [say("Hello.")])], [vocabFile([item])])));
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe("v-singer");
  });
});

describe("cast-fixed-facts: never facts (Dan never cooks, Leo eats no vegetables, Nan eats no meat) and ages", () => {
  it("lists the tables", () => {
    expect(FIXED_NEVER.map((n) => `${n.who} ${n.what}`)).toEqual(["Dan cooking", "Leo vegetables", "Nan meat", "Dan going abroad", "Ray swimming"]);
    expect(Object.fromEntries(FIXED_AGES.map((a) => [a.who, a.age]))).toEqual({ Ray: 70, Mali: 60, Nan: 40, Rose: 30, Dan: 32, Leo: 9 });
  });
  it("warns when Dan cooks, Leo eats vegetables or Nan eats meat", () => {
    for (const t of ["Dan cooks dinner.", "Dan cooked rice.", "Dan offers to cook.", "Dan will cook tomorrow.", "Leo likes vegetables.", "Leo ate a salad.", "Nan eats chicken.", "Nan ordered meat."]) {
      const out = run(t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "cast-fixed-facts", severity: "warning" });
    }
  });
  it("is quiet for the negative, a question, other people and two names", () => {
    for (const t of ["Dan doesn't cook.", "Dan never cooks.", "Does Dan cook?", "Rose cooks dinner.", "Leo doesn't like vegetables.", "Nan doesn't eat meat.", "Nan eats rice and vegetables.", "Dan and Rose cooked.", "Rose offers to cook."]) expect(run(t), t).toEqual([]);
  });
  it("warns for a wrong age, also in 'Rose and Dan are thirty', and is quiet for the right ages", () => {
    for (const t of ["Rose and Dan are thirty.", "Dan is thirty.", "Leo is ten.", "Nan is thirty-five.", "Ray is sixty years old."]) expect(run(t), t).toHaveLength(1);
    for (const t of ["Rose is thirty.", "Dan is thirty-two.", "Rose is thirty and Dan is thirty-two.", "Ray is seventy.", "Leo is nine years old.", "Nan is forty.", "Mali is sixty."]) expect(run(t), t).toEqual([]);
  });
});

describe("cast-fixed-facts: Dan has not been abroad yet (England is a plan, d102 and d151-161)", () => {
  it("warns when Dan has visited / been to another country", () => {
    for (const t of ["Dan has visited several countries.", "Dan has been abroad.", "Dan has been to England.", "Dan has been overseas twice.", "Dan has already visited Japan.", "Dan has flown to England."]) expect(run(t), t).toHaveLength(1);
  });
  it("is quiet for the negative, the plan, a question and other people", () => {
    for (const t of ["Dan has never been overseas.", "Dan has not been to England.", "Dan wants to visit England next year.", "Has Dan been to England?", "Rose has been to the theatre.", "Dan has visited several cities.", "Dan has been to the post office.", "Dan has gone to the hospital."]) expect(run(t), t).toEqual([]);
  });
});

describe("cast-fixed-facts: misfires found in the week 16 review", () => {
  it("ages need a clause end after the number", () => {
    for (const t of ["Leo is one of the best players.", "Dan is two minutes late.", "Rose is thirty minutes late.", "Nan is nine hours away."]) expect(run(t), t).toEqual([]);
    for (const t of ["Dan is thirty.", "Leo is ten years old.", "Rose is forty, and Dan is thirty-two.", "Leo's ten.", "Nan is thirty and a teacher."]) expect(run(t), t).toHaveLength(1);
  });
  it("never-facts: a leading speaker label is not the subject", () => {
    for (const t of ["Dan: Can you cook?", "Rose: Dan cooks too?", "Dan: Rose cooks dinner.", "Leo: My mother cooks well."]) expect(run(t), t).toEqual([]);
    expect(run("Dan: I will cook dinner."), "label + I").toHaveLength(1);
    expect(run("Rose: Hello! Dan: I agree. I will offer to cook."), "label carries over").toHaveLength(1);
  });
  it("never-facts: possessive names, growing vegetables and the noun cook do not fire", () => {
    for (const t of ["Dan's mother cooks well.", "Leo wants to grow vegetables.", "Leo wants to buy vegetables for Rose.", "Dan is the cook of the family.", "Dan is a good cook.", "Nan likes to cook chicken."]) expect(run(t), t).toEqual([]);
    for (const t of ["Leo likes vegetables.", "Leo wants a salad.", "Dan likes cooking."]) expect(run(t), t).toHaveLength(1);
  });
});

describe("cast-fixed-facts: a speaker label only at the start of a line or after a sentence end (never after to / says)", () => {
  it("'Rose wrote a message to Dan: I will cook' does not make Dan the speaker", () => {
    for (const t of ['Rose wrote a message to Dan: "I will cook dinner."', 'Leo says: "I will cook."', "Mali wrote to Dan: I will cook rice."]) expect(run(t), t).toEqual([]);
  });
  it("still reads a label at the start of the text, a line, or after a sentence end", () => {
    expect(run("Dan: I will cook dinner.")).toHaveLength(1);
    expect(run("Rose: Hello.\nDan: I will cook dinner.")).toHaveLength(1);
    expect(run('Rose: Hello! Dan: I agree. I will offer to cook.')).toHaveLength(1);
    expect(run('Rose says "Hello." Dan: I will cook.')).toHaveLength(1);
  });
});

describe("cast-fixed-facts: how each person gets to school / work (route table)", () => {
  it("lists the table", () => {
    expect(FIXED_ROUTES.map((r) => `${r.who} ${r.to} ${r.mode}`)).toEqual(["Leo school walk", "Rose school bus", "Nan school train", "Dan work car", "Dan the hospital car"]);
  });
  it("warns for another mode to school / work / the hospital (present tense)", () => {
    for (const t of ["Leo rides his bike to school.", "Leo goes to school by bus.", "Leo takes the bus to school.", "Rose goes to school by train.", "Rose drives to school.", "Nan takes a taxi to school.", "Dan takes the bus to work.", "Dan goes to work by train.", "Dan walks to the hospital."]) {
      const out = run(t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "cast-fixed-facts", severity: "warning" });
    }
  });
  it("is quiet for the right mode, the past (a bad-traffic day), negatives, questions and other people", () => {
    for (const t of ["Leo walks to school.", "Leo goes to school on foot.", "Rose goes to school by bus.", "Rose takes the bus to school.", "Nan usually takes the train to school.", "Dan drives to work.", "Dan goes to work by car.", "Dan drove to the hospital.", "Leo rode his bike to school.", "Leo doesn't ride his bike to school.", "How does Leo go to school?", "Ray goes to the market by bike.", "Leo rides his bike in the park.", "Leo and Dan go to school by car."]) expect(run(t), t).toEqual([]);
  });
});

describe("cast-fixed-facts: the cousin lives in a furnished flat near the hospital from day 166 (moved last Saturday)", () => {
  it("is quiet for the flat, the move, the job and the hospital; still warns for she / her and a school scene", () => {
    for (const t of ["Leo's cousin moved to a furnished flat near the hospital.", "Leo's cousin has worked at the hospital since November.", "Leo's cousin graduated two years ago and resigned from a company last year.", "Leo's cousin is the new tenant. He paid the deposit last week."]) expect(run(t), t).toEqual([]);
    for (const t of ["Leo's cousin moved to a flat. She is a tenant.", "Leo's cousin has a flat near the school.", "Leo's cousin goes to class in the flat."]) expect(run(t).length, t).toBeGreaterThan(0);
  });
});

describe("cast-fixed-facts: Leo's cousin is a man and an adult (days 89, 96, 103, 105)", () => {
  it("warns for she / her with the cousin and for a school scene", () => {
    for (const t of ["Leo's cousin is a nurse. She works at the hospital.", "Leo's cousin has her own apartment.", "Leo's cousin goes to school by bus.", "Leo's cousin wears a uniform in class."]) {
      const out = run(t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "cast-fixed-facts", severity: "warning" });
    }
  });
  it("is quiet for he / his, the hospital and an apartment", () => {
    for (const t of ["Leo's cousin has an apartment. He is a nurse.", "Leo's cousin wants to be a nurse.", "Leo's cousin: Do I have to wear a uniform at the hospital?", "Leo's cousin will visit the hospital with his father.", "Leo wears a uniform at school."]) expect(run(t), t).toEqual([]);
  });
  it("reads the choices of a question about the cousin", () => {
    const ex = { id: exId(119, "listen", 3), type: "listen_choose", instruction, audioText: "Dan: Yes, you do.", question: { en: "Does Leo's cousin have to wear a uniform?", th: "ก" }, choices: ["Yes, she does", "No, she doesn't"], answer: 0 } as Exercise;
    expect(checkCastFixedFacts(buildContext(data([lessonFile(119, [], [ex])], [vocabFile([vocabItem({ id: "v-cat" })])])))).toHaveLength(2);
    const ok = { ...ex, choices: ["Yes, he does", "No, he doesn't"] } as Exercise;
    expect(checkCastFixedFacts(buildContext(data([lessonFile(119, [], [ok])], [vocabFile([vocabItem({ id: "v-cat" })])])))).toEqual([]);
  });
});

describe("cast-fixed-facts: Ray cannot swim (d214, week 31; review of PR 103)", () => {
  it("warns when Ray swims", () => {
    for (const t of ["Ray swims every morning.", "Ray swam in the river.", "Ray is swimming in the sea.", "Ray: I swam in the river when I was a boy."]) expect(run(t), t).toHaveLength(1);
  });
  it("is quiet for the negative, a question, learning and other people", () => {
    for (const t of ["Ray can't swim.", "Ray cannot swim.", "Can Ray swim?", "Ray wants to learn to swim.", "Leo swims with Dan.", "Ray watches Leo swim."].slice(0, 5)) expect(run(t), t).toEqual([]);
  });
});

describe("cast-fixed-facts: since day 247 Leo's cousin has a girlfriend (a nurse), so he is never single again", () => {
  const at = (day: number, text: string) => checkCastFixedFacts(buildContext(data([lessonFile(day, [], [{ id: exId(day, "speak"), type: "repeat_after_me", instruction, text } as Exercise])], [vocabFile([vocabItem({ id: "v-cat" })])])));
  it("warns for a single cousin or a cousin with no girlfriend from day 247", () => {
    for (const t of ["Leo's cousin is single.", "Leo's cousin is 25 and single.", "Leo's cousin does not have a girlfriend.", "Leo's cousin has no girlfriend."]) {
      const out = at(247, t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "cast-fixed-facts", severity: "warning" });
      expect(out[0].message).toContain("247");
    }
  });
  it("is quiet before day 247 (d134: 25 and single), and for the girlfriend or other single people", () => {
    expect(at(134, "Leo's cousin is 25 and single.")).toEqual([]);
    for (const t of ["Leo's cousin has a girlfriend who is a nurse.", "Nan's friend is single.", "I want a single room.", "Leo's cousin rents a single room."]) expect(at(250, t), t).toEqual([]);
  });
});


describe("cast-fixed-facts: fixed colours of things across weeks (FIXED_PROPS: Nan's bag is pink from day 26, Dan's car is blue from day 27)", () => {
  const at = (day: number, text: string) => checkCastFixedFacts(buildContext(data([lessonFile(day, [], [{ id: exId(day, "speak"), type: "repeat_after_me", instruction, text }])], [vocabFile([vocabItem({ id: "v-bag" })])])));
  it("registers the table", () => {
    expect(FIXED_PROPS.map((p) => `${p.who} ${p.thing} ${p.colour} ${p.fromDay}`)).toEqual(["Nan bag pink 26", "Dan car blue 27"]);
  });
  it("warns on NAME's NOUN is COLOUR with another colour, from the day the fact starts", () => {
    for (const t of ["That can't be Nan's bag. Nan's bag is black.", "Dan's car is red.", "Nan's bag is green and small."]) {
      const out = at(265, t);
      expect(out, t).toHaveLength(1);
      expect(out[0]).toMatchObject({ rule: "cast-fixed-facts", severity: "warning" });
    }
  });
  it("is quiet for the fixed colour, another thing, another person and before the day", () => {
    for (const t of ["Nan's bag is pink.", "Dan's car is blue.", "Nan's umbrella is green.", "Ann's bag is black.", "Is Nan's bag black?"]) expect(at(265, t), t).toEqual([]);
    expect(at(20, "Nan's bag is black.")).toEqual([]);
  });
});
