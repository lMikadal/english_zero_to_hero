// Client-safe and pure. UK and US spellings of the same word are ONE answer in grading (canonicalAnswer writes the UK
// form), so an author never lists "gray" next to "grey". The table is a CLOSED list of pairs plus the inflections that
// really exist; there is deliberately no suffix rule ("-our -> -or" would turn four, hour, your, flour into other words).
// Left out because the other spelling is a different word (or too risky): check/cheque, story/storey, whisky/whiskey,
// spelt/spelled, smelt/smelled, kerb/curb (curb is also a verb), and anything not listed. A test keeps traps out and
// keeps the table consistent with the vocab bank. Documented in docs/CONTENT_SCHEMA.md ("การเทียบคำตอบ", ข้อ 8).
// Risk accepted, as in every folding: practise (verb) and practice (noun) fold to one word, so a learner who types the
// US verb spelling is right, and the UK noun/verb distinction is not graded.

type Pair = readonly [uk: string, us: string];

/** noun-like: word and plural (-s). */
const n = (uk: string, us: string): Pair[] => [[uk, us], [`${uk}s`, `${us}s`]];
/** -ise / -ize verb: base, third person, past, -ing. */
const ise = (uk: string, us: string): Pair[] => {
  const k = uk.slice(0, -1), u = us.slice(0, -1);
  return [[uk, us], [`${uk}s`, `${us}s`], [`${uk}d`, `${us}d`], [`${k}ing`, `${u}ing`]];
};
/** verb with regular -s, -ed, -ing (flavour/flavor, mould/mold): the stem keeps its silent e only where both spellings do. */
const vd = (uk: string, us: string): Pair[] => [[uk, us], [`${uk}s`, `${us}s`], [`${uk}ed`, `${us}ed`], [`${uk}ing`, `${us}ing`]];
/** -ll- / -l- verb: past, -ing, doer (travelled/traveled, travelling/traveling, traveller/traveler). */
const ll = (uk: string, us: string): Pair[] => [[`${uk}ed`, `${us}ed`], [`${uk}ing`, `${us}ing`], [`${uk}er`, `${us}er`], [`${uk}ers`, `${us}ers`]];

export const SPELLING_PAIRS: readonly Pair[] = [
  ...n("colour", "color"), ["coloured", "colored"], ["colouring", "coloring"], ["colourful", "colorful"],
  ...n("favourite", "favorite"), ...n("honour", "honor"), ...n("humour", "humor"), ...n("behaviour", "behavior"), ...n("flavour", "flavor"), ...n("favour", "favor"),
  ...n("labour", "labor"), ...n("harbour", "harbor"), ...n("neighbour", "neighbor"), ...n("neighbourhood", "neighborhood"),
  ...n("centre", "center"), ...n("metre", "meter"), ...n("kilometre", "kilometer"), ...n("centimetre", "centimeter"), ...n("litre", "liter"),
  ...n("theatre", "theater"), ...n("fibre", "fiber"), ...n("programme", "program"), ...n("mum", "mom"), ...n("aeroplane", "airplane"),
  ...n("defence", "defense"), ...n("catalogue", "catalog"), ...n("dialogue", "dialog"), ...n("tyre", "tire"), ...n("licence", "license"),
  ...n("doughnut", "donut"), ...n("yoghurt", "yogurt"), ["maths", "math"], ["jewellery", "jewelry"], ["pyjamas", "pajamas"],
  ["grey", "gray"], ["greys", "grays"], ["greyer", "grayer"], ["greyest", "grayest"], ["greyish", "grayish"], ["greying", "graying"],
  ...vd("mould", "mold"), ...vd("plough", "plow"), ...vd("flavour", "flavor").slice(2), ...vd("honour", "honor").slice(2), ...vd("labour", "labor").slice(2),
  ...vd("harbour", "harbor").slice(2), ["neighbouring", "neighboring"], ["neighboured", "neighbored"],
  ...n("omelette", "omelet"), ["chilli", "chili"], ["chillies", "chilies"], ...n("moustache", "mustache"), ["cosy", "cozy"], ["cosier", "cozier"], ["cosiest", "coziest"],
  ["judgement", "judgment"], ["judgements", "judgments"], ...vd("enrol", "enroll").slice(0, 2), ["enrolment", "enrollment"], ["axe", "ax"],
  ["centred", "centered"], ["centring", "centering"], ["catalogued", "cataloged"], ["cataloguing", "cataloging"], ["modelled", "modeled"],
  ...ise("organise", "organize"), ...ise("realise", "realize"), ...ise("recognise", "recognize"), ...ise("apologise", "apologize"),
  ...ise("memorise", "memorize"), ...ise("criticise", "criticize"), ...ise("summarise", "summarize"), ...ise("analyse", "analyze"),
  ["organisation", "organization"], ["organisations", "organizations"],
  ...ll("travell", "travel"), ...ll("cancell", "cancel").slice(0, 2), ...ll("labell", "label").slice(0, 2), ["modelling", "modeling"],
  ["practise", "practice"], ["practised", "practiced"], ["practising", "practicing"],
  ["learnt", "learned"], ["burnt", "burned"], ["dreamt", "dreamed"], ["ageing", "aging"],
].filter((p, i, all) => all.findIndex((q) => q[0] === p[0]) === i && all.findIndex((q) => q[1] === p[1]) === i) as Pair[];

const TO_UK = new Map<string, string>(SPELLING_PAIRS.map(([uk, us]) => [us, uk]));
const TO_US = new Map<string, string>(SPELLING_PAIRS.map(([uk, us]) => [uk, us]));

/** The UK spelling of a whole (lower-case) token; any other token unchanged. */
export const foldSpelling = (token: string): string => TO_UK.get(token) ?? token;

/** The other spelling of a table word, in either direction (colour -> color, color -> colour); undefined when not in the table. */
export const otherSpelling = (word: string): string | undefined => TO_US.get(word) ?? TO_UK.get(word);

/** True for the UK side of a pair (colour), false for the US side (color) and for words not in the table. */
export const isUkSpelling = (word: string): boolean => TO_US.has(word);

/**
 * US spellings that are ALSO a correct UK word of another sense (UK noun "practice", verb "tire", verb "license", software
 * "program", the device "meter"). Grading still folds them (accepted risk, docs/FINDINGS.md), but the vocab-spelling rule
 * must not demand the other spelling for an entry with such a headword: the entry may mean the other sense.
 */
const SENSE_DEPENDENT: ReadonlySet<string> = new Set(["practice", "practices", "tire", "tires", "license", "licenses", "program", "programs", "meter", "meters"]);
export const isSenseDependent = (word: string): boolean => SENSE_DEPENDENT.has(word);

/**
 * Closed table of compounds written as one word or two (review PR 118: "smartphone" was marked wrong against "smart phone").
 * Grading writes the one-word form. Only pairs where both spellings are standard and mean the same thing; no rule for other compounds.
 */
export const COMPOUND_PAIRS: readonly (readonly [two: string, one: string])[] = [
  ["smart phone", "smartphone"], ["smart phones", "smartphones"], ["web site", "website"], ["web sites", "websites"],
];
const COMPOUND_FIRST = new Map<string, Map<string, string>>();
for (const [two, one] of COMPOUND_PAIRS) {
  const [a, b] = two.split(" ");
  if (!COMPOUND_FIRST.has(a)) COMPOUND_FIRST.set(a, new Map());
  COMPOUND_FIRST.get(a)!.set(b, one);
}
/** Joins the two-word spellings of COMPOUND_PAIRS into their one-word form ("a smart phone" -> "a smartphone"). */
export function foldCompounds(tokens: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const one = COMPOUND_FIRST.get(tokens[i])?.get(tokens[i + 1] ?? "");
    if (one) { out.push(one); i++; } else out.push(tokens[i]);
  }
  return out;
}
