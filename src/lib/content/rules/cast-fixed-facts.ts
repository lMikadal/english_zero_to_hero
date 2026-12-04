// Rule "cast-fixed-facts" (WARNING): facts about the cast that never change, kept in one table (the cast-facts rule only compares
// the claims of one week with each other, so it cannot say "Dan drinks coffee" is the truth). Today: Dan drinks coffee, Rose drinks tea
// (weeks 6-7 fixed them: "Dan always drinks coffee", "Rose always has tea. She never drinks coffee").
// Read in learner-facing English and vocab examples: a sentence with exactly ONE cast name, no negation and no question, where that
// person drinks or has the wrong drink within three words after the verb. NOT detected: pronouns ("She drank coffee" after a name),
// two names in one sentence, a drink named far from the verb.
import type { Problem } from "../loader";
import { PLACE_NAMES, PROPER_NAMES } from "./allowlists";
import type { RuleContext } from "./context";
import { value as ageValue } from "./cast";
import { checkedEnglish } from "./grammar-not-yet";

export const CAST_FIXED_FACTS_RULE = "cast-fixed-facts";
export const FIXED_FACTS: readonly { who: string; drinks: string; never: string }[] = [
  { who: "Dan", drinks: "coffee", never: "tea" },
  { who: "Rose", drinks: "tea", never: "coffee" },
];
/** Where the cast lives, as the lessons state it (day 24 Nan "my house ... a small house", weeks 9 and 12 the family's white house and Mali's house). */
export const FIXED_HOMES: readonly { who: string; home: string }[] = [
  { who: "Leo", home: "house" }, { who: "Rose", home: "house" }, { who: "Mali", home: "house" }, { who: "Nan", home: "house" },
];

export function wrongHomeClaims(text: string): { who: string; sentence: string }[] {
  const out: { who: string; sentence: string }[] = [];
  for (const raw of text.replace(/[’‘ʼ´`]/g, "'").split(/(?<=[.!?])\s+|\n+/)) {
    const sentence = raw.trim();
    for (const { who } of FIXED_HOMES) {
      if (new RegExp(String.raw`\b${who}\s+(?:has|have|lives|live|owns)\b[^.?!]*\b(?:apartment|flat)\b|\b${who}'s\s+(?:apartment|flat)\b`, "i").test(sentence)) out.push({ who, sentence });
    }
  }
  return out;
}

/** Who wants to be what (week 15): Leo a pilot, his cousin a nurse. */
export const FIXED_DREAMS: readonly { who: string; job: string; pattern: RegExp }[] = [
  { who: "Leo", job: "pilot", pattern: /\bLeo\s+wants to be (?:a|an)\s+([a-z]+)/g },
  { who: "Leo's cousin", job: "nurse", pattern: /\bLeo's cousin\s+wants to be (?:a|an)\s+([a-z]+)/g },
];
export function wrongDreamClaims(text: string): { who: string; job: string; got: string; sentence: string }[] {
  const out: { who: string; job: string; got: string; sentence: string }[] = [];
  for (const raw of text.replace(/[’‘ʼ´`]/g, "'").split(/(?<=[.!?])\s+|\n+/)) {
    for (const d of FIXED_DREAMS) for (const m of raw.matchAll(d.pattern)) if (m[1] !== d.job) out.push({ who: d.who, job: d.job, got: m[1], sentence: raw.trim() });
  }
  return out;
}

/**
 * Things a character never does, each checked against the lessons before it went in (week 16 review):
 *  - Dan never cooks: day 38 "Dan doesn't cook", day 44 "Dan never cooks" (Rose cooks: days 38, 41, 72, 85, 91);
 *  - Leo eats no vegetables: day 38 and day 41 "Leo doesn't like vegetables";
 *  - Nan eats no meat: day 38 and day 42 "I don't eat meat", checkpoint 60 "Nan doesn't eat meat".
 * A sentence with exactly one cast name, no negation and no question that has that person do or eat it warns. Patterns read: <Name> ... cook / cooks / cooked / cooking;
 * <Name> ... eats / ate / likes / orders / wants / has ... vegetable(s) / salad (Leo) or meat / chicken / pork / beef (Nan).
 */
const EAT = String.raw`(?:eats?|ate|likes?|liked|orders?|ordered|wants?|wanted|has|had)\b(?!\s+to\b)`;
// "cook" as a verb: -s/-ed/-ing always; bare "cook" only after a name, "to" or a modal ("the cook", "a good cook" are nouns)
const COOK = String.raw`(?:[^.?!]*?\b(?:cooks|cooked|cooking|(?:will|can|could|must|should|would|may|to)\s+cook)\b|\s+cook\b)`;
export const FIXED_NEVER: readonly { who: string; what: string; pattern: RegExp }[] = [
  { who: "Dan", what: "cooking", pattern: new RegExp(String.raw`\bDan\b(?!'s)${COOK}`) },
  { who: "Leo", what: "vegetables", pattern: new RegExp(String.raw`\bLeo\b(?!'s)[^.?!]*\b${EAT}[^.?!]*\b(?:vegetables?|salad)\b`) },
  { who: "Nan", what: "meat", pattern: new RegExp(String.raw`\bNan\b(?!'s)[^.?!]*\b${EAT}[^.?!]*\b(?:meat|chicken|pork|beef)\b`) },
  // Dan has not been abroad: England is a plan (d102), the visa is a plan (week 19). LIFT this entry (delete it and its test) in the lesson where Dan actually goes.
  { who: "Dan", what: "going abroad", pattern: /\bDan\b(?!'s)\s+has\s+(?:already\s+|just\s+|also\s+|often\s+)?(?:visited|been\s+to|flown\s+to|been|gone)\b[^.?!]*?\b(?:countries|abroad|overseas|foreign|England|Japan)\b/ },
  // Ray cannot swim (d214 "I can't swim!", week 31); learning to swim is a plan and stays free
  { who: "Ray", what: "swimming", pattern: /\bRay\b(?!'s)(?![^.?!]*\blearn)[^.?!]*\b(?:swims?|swam|swimming|swum)\b/ },
];
export function wrongNeverClaims(text: string): { who: string; what: string; sentence: string }[] {
  const out: { who: string; what: string; sentence: string }[] = [];
  const clean = text.replace(/[’‘ʼ´`]/g, "'");
  // split at speaker labels ("Dan: ...") and sentence ends; the label's speaker is the "I" of the sentences that follow
  for (const segment of clean.split(/\n+|(?<=^|[.!?"”]\s+)(?=[A-Z][a-z]+:\s)/)) {
    const label = /^\s*([A-Z][a-z]+):\s*/.exec(segment);
    const speaker = label && (PROPER_NAMES as readonly string[]).includes(label[1]) ? label[1] : undefined;
    const body = label ? segment.slice(label[0].length) : segment;
    for (const raw of body.split(/(?<=[.!?])\s+/)) {
      let sentence = raw.trim();
      if (!sentence || /\?\s*$/.test(sentence) || /\bnot\b|n't\b|\bnever\b|\bcannot\b/i.test(sentence)) continue;
      const hasName = [...sentence.matchAll(NAME_RE)].some((m) => !sentence.startsWith("'s", m.index! + m[0].length));
      if (!hasName && speaker && /\bI\b/.test(sentence)) sentence = sentence.replace(/\bI\b/, speaker);
      const names = new Set([...sentence.matchAll(NAME_RE)].filter((m) => !sentence.startsWith("'s", m.index! + m[0].length)).map((m) => m[1]).filter((n) => !(PLACE_NAMES as readonly string[]).includes(n)));
      if (names.size !== 1) continue;
      for (const f of FIXED_NEVER) if (names.has(f.who) && f.pattern.test(sentence)) out.push({ who: f.who, what: f.what, sentence: raw.trim() });
    }
  }
  return out;
}

/** The ages the lessons state: Ray 70 (day 45), Mali 60 (days 31, 61), Nan 40 (days 35, 92), Rose 30 (days 27, 35), Dan 32 (days 27, 31, checkpoint 30), Leo 9 (days 27, 29, 35, 57). */
export const FIXED_AGES: readonly { who: string; age: number }[] = [
  { who: "Ray", age: 70 }, { who: "Mali", age: 60 }, { who: "Nan", age: 40 }, { who: "Rose", age: 30 }, { who: "Dan", age: 32 }, { who: "Leo", age: 9 },
];
const NUM_WORDS = String.raw`(?:\d{1,3}|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)`;
const AGE_CLAIM = new RegExp(String.raw`\b(Ray|Mali|Nan|Rose|Dan|Leo)(?:\s+and\s+(Ray|Mali|Nan|Rose|Dan|Leo))?(?:\s+(?:is|are)\s+|'s\s+)(${NUM_WORDS})(?=\s*(?:years?\s+old\b|[.,!?;:]|and\b|$))`, "gi");
export function wrongAgeClaims(text: string): { who: string; said: number; age: number; sentence: string }[] {
  const out: { who: string; said: number; age: number; sentence: string }[] = [];
  for (const raw of text.replace(/[’‘ʼ´`]/g, "'").split(/(?<=[.!?])\s+|\n+|,\s+(?=and\b)/)) {
    for (const m of raw.matchAll(AGE_CLAIM)) {
      const said = ageValue(m[3]);
      if (said === undefined) continue;
      for (const who of [m[1], m[2]].filter(Boolean)) {
        const fact = FIXED_AGES.find((a) => a.who.toLowerCase() === who.toLowerCase());
        if (fact && fact.age !== said) out.push({ who: fact.who, said, age: fact.age, sentence: raw.trim() });
      }
    }
  }
  return out;
}

/**
 * How the cast gets to school / work (checked against the lessons, week 17 review): Leo walks to school (days 45, 48), Rose goes to school
 * by bus (days 45, 81, checkpoint 60), Nan goes to school by train (days 45, 48), Dan drives to work (day 45) and to the hospital (day 81).
 * Day 81 has ONE past exception ("Last Friday the traffic was terrible ... Leo rode his bike to school"), so only the present tense is read.
 * A sentence with exactly one cast name, no negation, no question and no past form that names another mode to the destination warns.
 */
export const FIXED_ROUTES: readonly { who: string; to: string; mode: string }[] = [
  { who: "Leo", to: "school", mode: "walk" }, { who: "Rose", to: "school", mode: "bus" }, { who: "Nan", to: "school", mode: "train" },
  { who: "Dan", to: "work", mode: "car" }, { who: "Dan", to: "the hospital", mode: "car" },
];
const MODES: readonly (readonly [mode: string, pattern: RegExp])[] = [
  ["walk", /\bwalks?\b|\bon foot\b/i], ["bus", /\bbus\b/i], ["train", /\btrain\b/i], ["car", /\bdrives?\b|\bcar\b/i], ["bike", /\brides?\b|\bbike\b|\bbicycle\b/i], ["taxi", /\btaxi\b/i],
];
export function wrongRouteClaims(text: string): { who: string; to: string; said: string; mode: string; sentence: string }[] {
  const out: { who: string; to: string; said: string; mode: string; sentence: string }[] = [];
  for (const raw of text.replace(/[’‘ʼ´`]/g, "'").split(/(?<=[.!?])\s+|\n+/)) {
    const sentence = raw.trim();
    if (!sentence || /\?\s*$/.test(sentence) || /\bnot\b|n't\b|\bnever\b/i.test(sentence) || /\b(?:rode|drove|took|walked|went|was|were|yesterday|last)\b/i.test(sentence)) continue;
    const names = new Set([...sentence.matchAll(NAME_RE)].filter((m) => !sentence.startsWith("'s", m.index! + m[0].length)).map((m) => m[1]).filter((n) => !(PLACE_NAMES as readonly string[]).includes(n)));
    if (names.size !== 1) continue;
    const [who] = [...names];
    const to = /\bto (school|work|the hospital)\b/i.exec(sentence)?.[1]?.toLowerCase();
    if (!to) continue;
    const fact = FIXED_ROUTES.find((r) => r.who === who && r.to === to);
    if (!fact) continue;
    const said = MODES.filter(([, p]) => p.test(sentence)).map(([m]) => m);
    if (said.length > 0 && !said.includes(fact.mode)) out.push({ who, to, said: said[0], mode: fact.mode, sentence });
  }
  return out;
}

/**
 * Leo's cousin is a man and an adult (days 89, 96 "he", "His rent is high"; days 103, 105 he wants to be a nurse and will visit the hospital and meet Dan):
 * "she / her" next to the cousin, or a school / class scene for him, warns. Read: a sentence with "cousin" (or the sentence after it that starts with She / Her).
 */
export function wrongCousinClaims(text: string): { sentence: string; why: string }[] {
  const out: { sentence: string; why: string }[] = [];
  let prevCousin = false;
  for (const raw of text.replace(/[’‘ʼ´`]/g, "'").split(/(?<=[.!?])\s+|\n+/)) {
    const sentence = raw.trim();
    const has = /\bcousin\b/i.test(sentence);
    if ((has || prevCousin) && /\b(?:she|her|hers|herself|she's)\b/i.test(sentence) && (has || /^\s*(?:she|her)\b/i.test(sentence))) out.push({ sentence, why: "the cousin is a man: he / his" });
    else if (has && /\b(?:school|class|homework)\b/i.test(sentence)) out.push({ sentence, why: "the cousin is an adult (apartment, nurse, the hospital), not a pupil" });
    prevCousin = has;
  }
  return out;
}

/** Day 247: Leo's cousin has a girlfriend (a nurse at his hospital). From then on he is never "single" again (d134 said "25 and single"). */
export const COUSIN_GIRLFRIEND_DAY = 247;
export function cousinSingleClaims(text: string): string[] {
  return text.replace(/[’‘ʼ´`]/g, "'").split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter((sentence) =>
    /\bcousin\b/i.test(sentence) && (/\bcousin(?:'s)?\b[^.?!]*?\b(?:is|was|'s)\s+(?:still\s+|\w+\s+and\s+)?single\b/i.test(sentence) || /\b(?:has\s+no|(?:does\s+not|doesn't|did\s+not|didn't)\s+have\s+a|(?:has\s+not|hasn't)\s+got\s+a)\s+girlfriend\b/i.test(sentence)));
}

/** Things whose colour is a fixed fact of the cast across weeks (cast-props checks only one week): NAME's THING is COLOUR. */
export const FIXED_PROPS: readonly { who: string; thing: string; colour: string; fromDay: number }[] = [
  { who: "Nan", thing: "bag", colour: "pink", fromDay: 26 }, // Nan buys a pink bag on day 26 (d27 "Nan's bag is pink")
  { who: "Dan", thing: "car", colour: "blue", fromDay: 27 }, // the family's big blue car (d27, d162)
];
const PROP_COLOURS = "red|blue|green|yellow|black|white|brown|orange|pink|grey|gray|purple";
export function wrongPropClaims(text: string, day: number): { who: string; thing: string; colour: string; said: string; sentence: string }[] {
  const out: { who: string; thing: string; colour: string; said: string; sentence: string }[] = [];
  for (const raw of text.replace(/[’‘ʼ´`]/g, "'").split(/(?<=[.!?])\s+|\n+/)) {
    const sentence = raw.trim();
    if (!sentence || /\?\s*$/.test(sentence)) continue;
    for (const p of FIXED_PROPS) {
      if (day < p.fromDay) continue;
      const m = new RegExp(String.raw`\b${p.who}'s\s+${p.thing}\s+is\s+(${PROP_COLOURS})\b`, "i").exec(sentence);
      if (m && m[1].toLowerCase() !== p.colour) out.push({ who: p.who, thing: p.thing, colour: p.colour, said: m[1].toLowerCase(), sentence });
    }
  }
  return out;
}

const NAME_RE = new RegExp(`\\b(${PROPER_NAMES.join("|")})\\b`, "g");
const VERB = String.raw`(?:drink|drinks|drank|has|have|had)`;

export function wrongDrinkClaims(text: string): { who: string; never: string; sentence: string }[] {
  const out: { who: string; never: string; sentence: string }[] = [];
  for (const raw of text.replace(/[’‘ʼ´`]/g, "'").split(/(?<=[.!?])\s+|\n+/)) {
    const sentence = raw.trim();
    if (!sentence || /\?\s*$/.test(sentence) || /\bnot\b|n't\b|\bnever\b/i.test(sentence)) continue;
    const names = new Set([...sentence.matchAll(NAME_RE)].map((m) => m[1]));
    if (names.size !== 1) continue;
    for (const fact of FIXED_FACTS) {
      if (!names.has(fact.who)) continue;
      if (new RegExp(String.raw`\b${VERB}\b(?:\s+\w+){0,3}?\s+${fact.never}\b`, "i").test(sentence)) out.push({ who: fact.who, never: fact.never, sentence });
    }
  }
  return out;
}

export function checkCastFixedFacts(ctx: RuleContext): Problem[] {
  const problems: Problem[] = [];
  const report = (file: string, id: string, where: string, c: { who: string; never: string; sentence: string }) => {
    const f = FIXED_FACTS.find((x) => x.who === c.who)!;
    problems.push({ rule: CAST_FIXED_FACTS_RULE, file, id, severity: "warning", message: `${where} "${c.sentence}": ${c.who} drinks ${f.drinks}, never ${c.never} (a fixed fact of the cast since weeks 6-7). Change the drink or the person.` });
  };
  const reportHome = (file: string, id: string, where: string, c: { who: string; sentence: string }) =>
    problems.push({ rule: CAST_FIXED_FACTS_RULE, file, id, severity: "warning", message: `${where} "${c.sentence}": ${c.who} lives in a house (a fixed fact of the cast: day 24 and the family weeks), not in an apartment. Use another person (Leo's cousin has an apartment) or "house".` });
  const reportDream = (file: string, id: string, where: string, c: { who: string; job: string; got: string; sentence: string }) =>
    problems.push({ rule: CAST_FIXED_FACTS_RULE, file, id, severity: "warning", message: `${where} "${c.sentence}": ${c.who} wants to be a ${c.job} (week 15), not a ${c.got}.` });
  const reportNever = (file: string, id: string, where: string, c: { who: string; what: string; sentence: string }) =>
    problems.push({ rule: CAST_FIXED_FACTS_RULE, file, id, severity: "warning", message: `${where} "${c.sentence}": ${c.who} never ${c.what === "cooking" ? "cooks" : c.what === "meat" ? "eats meat" : "eats vegetables"} (days 38-44, 42, checkpoint 60). Use another person or a negative.` });
  const reportAge = (file: string, id: string, where: string, c: { who: string; said: number; age: number; sentence: string }) =>
    problems.push({ rule: CAST_FIXED_FACTS_RULE, file, id, severity: "warning", message: `${where} "${c.sentence}": ${c.who} is ${c.age} in the lessons (not ${c.said}).` });
  const reportRoute = (file: string, id: string, where: string, c: { who: string; to: string; said: string; mode: string; sentence: string }) =>
    problems.push({ rule: CAST_FIXED_FACTS_RULE, file, id, severity: "warning", message: `${where} "${c.sentence}": ${c.who} goes to ${c.to} by ${c.mode === "walk" ? "foot (walks)" : c.mode === "car" ? "car (drives)" : c.mode} in the lessons (days 45, 48, 81), not by ${c.said}.` });
  const reportCousin = (file: string, id: string, where: string, c: { sentence: string; why: string }) =>
    problems.push({ rule: CAST_FIXED_FACTS_RULE, file, id, severity: "warning", message: `${where} "${c.sentence}": ${c.why} (days 89, 96, 103, 105).` });
  for (const [id] of ctx.taughtIn) {
    const entry = ctx.bank.get(id);
    entry?.item.examples.forEach((ex, i) => { for (const c of wrongDrinkClaims(ex.en)) report(entry.file, id, `examples[${i}]`, c); for (const c of wrongHomeClaims(ex.en)) reportHome(entry.file, id, `examples[${i}]`, c); for (const c of wrongDreamClaims(ex.en)) reportDream(entry.file, id, `examples[${i}]`, c); for (const c of wrongNeverClaims(ex.en)) reportNever(entry.file, id, `examples[${i}]`, c); for (const c of wrongAgeClaims(ex.en)) reportAge(entry.file, id, `examples[${i}]`, c); for (const c of wrongRouteClaims(ex.en)) reportRoute(entry.file, id, `examples[${i}]`, c); for (const c of wrongCousinClaims(ex.en)) reportCousin(entry.file, id, `examples[${i}]`, c); });
  }
  for (const { file, day, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) { for (const c of wrongDrinkClaims(f.text)) report(file, ex.id, f.field, c); for (const c of wrongHomeClaims(f.text)) reportHome(file, ex.id, f.field, c); for (const c of wrongDreamClaims(f.text)) reportDream(file, ex.id, f.field, c); for (const c of wrongNeverClaims(f.text)) reportNever(file, ex.id, f.field, c); for (const c of wrongAgeClaims(f.text)) reportAge(file, ex.id, f.field, c); for (const c of wrongRouteClaims(f.text)) reportRoute(file, ex.id, f.field, c); for (const c of wrongCousinClaims(f.text)) reportCousin(file, ex.id, f.field, c); }
        for (const f of checkedEnglish(ex)) for (const c of wrongPropClaims(f.text, day)) problems.push({ rule: CAST_FIXED_FACTS_RULE, file, id: ex.id, severity: "warning", message: `${f.field} "${c.sentence}": ${c.who}'s ${c.thing} is ${c.colour} in the lessons (since day ${FIXED_PROPS.find((p) => p.who === c.who && p.thing === c.thing)!.fromDay}), not ${c.said}. Change the colour, or use another person or thing.` });
        if (day >= COUSIN_GIRLFRIEND_DAY) for (const f of checkedEnglish(ex)) for (const sentence of cousinSingleClaims(f.text)) problems.push({ rule: CAST_FIXED_FACTS_RULE, file, id: ex.id, severity: "warning", message: `${f.field} "${sentence}": since day ${COUSIN_GIRLFRIEND_DAY} Leo's cousin has a girlfriend (a nurse at his hospital), so he is not single. Change the sentence or the person.` });
        if (ex.type === "listen_choose" && /\bcousin\b/i.test(ex.question.en)) ex.choices.forEach((ch, i) => { for (const c of wrongCousinClaims(`cousin ${ch}`)) reportCousin(file, ex.id, `choices[${i}]`, { ...c, sentence: ch }); });
      }
    }
  }
  return problems;
}
