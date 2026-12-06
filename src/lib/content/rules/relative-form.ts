// Rules for week 35 (relative clauses with who / which / that). Read in every learner-facing English text and accepted answer;
// grammar cards are skipped (a card shows the mistake on purpose).
//  "relative-form"   (ERROR) the classic mistakes of Thai learners (ที่ / ซึ่ง is one word for all of them):
//                            which after a people noun ("the man which lives here"), who after a thing noun ("the bus who goes"),
//                            a doubled subject ("the man who he lives here", "the bus that it goes") or object ("the book that I read it",
//                            "the man who I met him"), and what as a relative pronoun ("the thing what I like").
//                            Nouns that are neither clearly people nor things (animals, groups: cat, team, family) are not read for
//                            who / which; a noun complement ("the news that it is closed"), so ... that and that as a determiner are skipped.
//                            Weeks 36-37 add three where / whose mistakes: which / that for a place whose clause has no object and no preposition
//                            ("the place which I was born", "the town that I live": use where, or a preposition at the end), who's for whose
//                            ("the man who's car is red", "Who's bag is this?": who's is who is) and a possessive after whose ("whose his car").
//  "relative-accept" (ERROR) a translation (translate_th_en accept) with a relative clause accepts the other correct pronouns:
//                            who <-> that for people, which <-> that for things, and the form with no pronoun when the pronoun is the
//                            object ("The cake that Rose made" -> "The cake Rose made"; never for a subject: "The man lives here" is
//                            another sentence). The grader does not swap relative pronouns.
import { canonicalAnswer } from "@/lib/answers/equivalents";
import { normalizeAnswer } from "@/lib/answers/normalize";
import type { Problem } from "../loader";
import { PROPER_NAMES } from "./allowlists";
import type { RuleContext } from "./context";
import { checkedEnglish, grammarGates, isReportingThat, relativeClauses } from "./grammar-not-yet";

export const RELATIVE_FORM_RULE = "relative-form";
export const RELATIVE_ACCEPT_RULE = "relative-accept";

/** People nouns (singular and plural): who or that after them, never which. */
export const PERSON_NOUNS: ReadonlySet<string> = new Set([
  "man", "men", "woman", "women", "person", "people", "boy", "boys", "girl", "girls", "child", "children", "kid", "kids", "baby", "babies", "adult", "adults", "teenager", "teenagers",
  "friend", "friends", "teacher", "teachers", "doctor", "doctors", "nurse", "nurses", "student", "students", "father", "mother", "parent", "parents", "brother", "sister", "son", "daughter",
  "uncle", "aunt", "cousin", "cousins", "grandfather", "grandmother", "husband", "wife", "neighbour", "neighbours", "colleague", "colleagues", "boss", "manager", "owner", "customer", "customers",
  "waiter", "chef", "driver", "pilot", "farmer", "farmers", "worker", "workers", "artist", "artists", "singer", "singers", "player", "players", "writer", "author", "poet", "painter", "dancer",
  "actor", "actors", "photographer", "journalist", "journalists", "reporter", "guest", "guests", "tourist", "tourists", "visitor", "visitors", "passenger", "passengers", "patient", "patients",
  "king", "queen", "ruler", "scientist", "engineer", "mechanic", "dentist", "lawyer", "judge", "police", "assistant", "employee", "employer", "landlord", "tenant", "winner", "athlete", "hero",
  "beginner", "expert", "champion", "receptionist", "cleaner", "designer", "agent", "client", "clients", "coach", "inventor", "genius", "stranger", "classmate", "classmates",
  // week 36: family and relationships
  "girlfriend", "boyfriend", "partner", "partners", "relative", "relatives", "grandchild", "grandchildren", "nephew", "niece", "twin", "twins", "grandparent", "grandparents",
  // weeks 51-52: school and job words
  "pupil", "pupils", "candidate", "candidates", "leader", "leaders",
]);
const PEOPLE_FORMS = [...PERSON_NOUNS].flatMap((w) => [w, `${w}s`]);
/** Neither clearly people nor clearly things: who and which both occur (pets, groups), or the word has both senses. */
const EITHER = new Set(["cat", "cats", "dog", "dogs", "horse", "bird", "team", "teams", "family", "class", "club", "company", "crew", "audience", "crowd", "band", "fan", "fans", "guide", "star", "character", "group", "staff", "couple", "couples", "community"]);
const ANIMAL_TOPIC_WORDS = new Set(["animal", "animals", "monkey", "elephant", "tiger", "snake", "frog", "turtle", "cow", "duck", "buffalo", "butterfly", "insect", "mouse", "fish"]);
const SUBJECTS = new Set(["i", "you", "he", "she", "it", "we", "they"]);
const NAMES = new Set(PROPER_NAMES.map((n) => n.toLowerCase()));
const DETS = new Set(["the", "a", "an", "my", "your", "his", "her", "our", "their", "this", "these", "those"]);
/** Verbs that take no object (and be): after "who he" / "that it" they show the pronoun is a second subject. */
const NO_OBJECT = /^(?:is|are|was|were|lives?|lived|works?|worked|goes|go|went|comes?|came|sits?|sat|stands?|stood|runs?|ran|sleeps?|slept|arrives?|arrived|walks?|walked|swims?|swam|travels?|travelled|stays?|stayed|happened|happens?|leaves?|left|starts?|started|opens?|opened|closes?|closed)$/;
const QUESTION_VERB = /^(?:tell|tells|told|ask|asks|asked|show|shows|showed|teach|teaches|taught|know|knows|knew|remember|remembers|remembered|explain|explains|explained|understand|see|saw|say|says|said|hear|heard|forget|forgot|guess|decide|decided)$/;

/** Nouns with a "that" clause of their own (the news that it is closed): not a relative clause. */
const COMPLEMENT = new Set(["news", "idea", "fact", "hope", "reason", "feeling", "chance", "sign", "truth", "promise", "message", "story", "word"]);
// A transitive verb after "which it" is not read: "the shop which it sells bread" (wrong) and "the bread which it sells" (right) look alike.
type Finder = (tokens: string[]) => string | undefined;

/** A people noun, singular or plural (assistants, nurses, waitresses). */
export function isPerson(w: string): boolean {
  return PERSON_NOUNS.has(w) || PERSON_NOUNS.has(w.replace(/s$/, "")) || PERSON_NOUNS.has(w.replace(/es$/, ""));
}
function isThing(w: string, nouns: ReadonlySet<string>): boolean {
  return nouns.has(w) && !isPerson(w) && !EITHER.has(w) && !ANIMAL_TOPIC_WORDS.has(w) && !/(?:er|or|ist|ian)s?$/.test(w);
}

/** Places: "the place where ..." (where = in / at that place). */
const PLACE_NOUNS = new Set(["place", "town", "city", "village", "country", "house", "home", "flat", "apartment", "room", "cafe", "restaurant", "hotel", "shop", "market", "school", "university", "college", "hospital", "office", "street", "park", "beach", "island", "area", "building", "church", "temple", "station", "airport", "farm", "garden", "neighbourhood", "coast", "seaside"]);
/** Verbs that take no object (and "was / were born"): after "the town that I ..." they need where or a preposition at the end of the clause. */
const PLACE_VERB = /^(?:live|lives|lived|work|works|worked|stay|stays|stayed|sleep|sleeps|slept|study|studies|studied|grow|grew|grows|met|meet)$/;
const WHOSE_POSSESSIVE = new Set(["his", "her", "their", "my", "your", "our", "its", "the", "a", "an"]);
const PREPOSITION_END = new Set(["in", "at", "on", "to", "from", "near", "with", "for"]);

function whereWhoseMistake(t: string[], i: number, nouns: ReadonlySet<string>): string | undefined {
  const w = t[i], prev = t[i - 1], next = t[i + 1] ?? "";
  if (w === "who's" && nouns.has(next) && !DETS.has(next) && (i === 0 || nouns.has(prev) || prev === "," || prev === ":"))
    return `"who's ${next}": who's is "who is"; for the owner use whose ("whose ${next}").`;
  if (w === "whose" && WHOSE_POSSESSIVE.has(next)) return `"whose ${next}": whose already means "his / her / their", so leave out "${next}" ("whose ${t[i + 2] ?? "..."}").`;
  if ((w === "which" || w === "that") && PLACE_NOUNS.has(prev)) {
    let j = i + 1;
    if (SUBJECTS.has(t[j]) || NAMES.has(t[j])) j += 1;
    else if (DETS.has(t[j]) && nouns.has(t[j + 1] ?? "")) j += 2;
    else return undefined;
    let verb = t[j] ?? "";
    if ((verb === "was" || verb === "were") && t[j + 1] === "born") { verb = "was born"; j += 2; }
    else if (PLACE_VERB.test(verb)) j += (/^gr[eo]w/.test(verb) && t[j + 1] === "up") ? 2 : 1;
    else return undefined;
    if (PREPOSITION_END.has(t[j] ?? "")) return undefined;
    return `"${prev} ${w} ... ${verb}": the clause has no object, so ${w} needs a preposition; use where ("the ${prev} where ... ${verb}") or put the preposition at the end ("the ${prev} that ... ${verb} in").`;
  }
  return undefined;
}

function findMistake(t: string[], nouns: ReadonlySet<string>): string | undefined {
  const soThat = t.some((x) => x === "so" || x === "such");
  if (t[0] === "who's") { const m = whereWhoseMistake(t, 0, nouns); if (m) return m; }
  for (let i = 1; i < t.length; i++) {
    const w = t[i], prev = t[i - 1], next = t[i + 1] ?? "";
    const ww = whereWhoseMistake(t, i, nouns);
    if (ww) return ww;
    if (w === "which" && isPerson(prev) && t[i - 2] !== "of") return `"${prev} which": use who or that for people ("the ${prev} who ...").`;
    if (w === "who" && isThing(prev, nouns) && t[i - 2] !== ",")
      return `"${prev} who": use which or that for things ("the ${prev} that ...").`;
    if (w === "what" && (nouns.has(prev) || /^(?:everything|something|anything|nothing|all)$/.test(prev)) && (SUBJECTS.has(next) || NAMES.has(next) || DETS.has(next)) && !t.slice(Math.max(0, i - 4), i).some((x) => QUESTION_VERB.test(x)))
      return `"${prev} what": what is not a relative pronoun; use that / which for things and who / that for people ("the ${prev} that I like").`;
    if ((w === "who" || w === "which" || w === "that") && nouns.has(prev) && !(w === "that" && (soThat || COMPLEMENT.has(prev) || isReportingThat(t, i)))) {
      if (["he", "she", "it", "they"].includes(next) && NO_OBJECT.test(t[i + 2] ?? "")) return `"${prev} ${w} ${next} ${t[i + 2]}": ${w} is already the subject of the clause, so ${next} is one subject too many ("the ${prev} ${w} ${t[i + 2]} ...").`;
      if ((SUBJECTS.has(next) || NAMES.has(next)) && next !== "it") {
        const obj = t[i + 3] ?? "";
        const thing = isThing(prev, nouns) && w !== "who" && obj === "it";
        const person = isPerson(prev) && w !== "which" && ["him", "her", "them"].includes(obj);
        if ((thing || person) && t[i + 4] !== "to" && t[i + 4] !== "for") return `"${prev} ${w} ${next} ${t[i + 2]} ${obj}": ${w} is already the object of the clause, so "${obj}" is one object too many ("the ${prev} ${w} ${next} ${t[i + 2]} ...").`;
      }
    }
  }
  return undefined;
}

function nounForms(ctx: RuleContext): ReadonlySet<string> {
  return grammarGates(ctx).get("who / which / that + verb (relative clause)")?.nouns ?? new Set<string>();
}

export function checkRelativeForm(ctx: RuleContext): Problem[] {
  const nouns = new Set([...nounForms(ctx), ...PEOPLE_FORMS]);
  const problems: Problem[] = [];
  const find: Finder = (t) => findMistake(t, nouns);
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type === "grammar_note") continue;
        for (const f of checkedEnglish(ex)) {
          if (f.drill) continue;
          for (const raw of f.text.split(/(?<=[.!?])\s+|\n+/)) {
            const t = raw.replace(/[’]/g, "'").toLowerCase().match(/[a-z]+(?:'[a-z]+)?|[,:;"“”()/]/g) ?? []; // punctuation stays a token ("cousin: Which ...")
            const m = find(t);
            if (m) problems.push({ rule: RELATIVE_FORM_RULE, file, id: ex.id, message: `${f.field} "${raw.trim()}": ${m}` });
          }
        }
      }
    }
  }
  return problems;
}

const norm = (s: string) => canonicalAnswer(normalizeAnswer(s));

/** The other correct forms of one accepted answer with a relative clause (empty when it has none). */
function relativeVariants(answer: string, nouns: ReadonlySet<string>, verbs: ReadonlySet<string>): string[] {
  const words = answer.split(/\s+/);
  const low = words.map((w) => w.toLowerCase().replace(/[.,!?]+$/, ""));
  const out: string[] = [];
  for (let i = 1; i < words.length; i++) {
    const w = low[i];
    if (w !== "who" && w !== "which" && w !== "that") continue;
    const kinds = relativeClauses(low.slice(0, i + 3).join(" "), nouns, verbs);
    if (kinds.length === 0) continue;
    const prev = low[i - 1];
    const object = kinds[kinds.length - 1] === "object";
    const swap = (to: string) => [...words.slice(0, i), to, ...words.slice(i + 1)].join(" ");
    const others = w === "that" ? (isPerson(prev) ? ["who"] : isThing(prev, nouns) ? ["which"] : []) : ["that"];
    for (const o of others) out.push(swap(o));
    if (object) out.push([...words.slice(0, i), ...words.slice(i + 1)].join(" "));
  }
  return out;
}

export function checkRelativeAccept(ctx: RuleContext): Problem[] {
  const gate = grammarGates(ctx).get("who / which / that + verb (relative clause)");
  const nouns = new Set([...(gate?.nouns ?? []), ...PEOPLE_FORMS]), verbs = gate?.verbs ?? new Set<string>();
  const problems: Problem[] = [];
  for (const { file, sections } of ctx.units) {
    for (const section of sections) {
      for (const ex of section.exercises) {
        if (ex.type !== "translate_th_en") continue;
        const accepted = new Set(ex.accept.map(norm));
        const missing: string[] = [];
        for (const a of ex.accept) for (const v of relativeVariants(a, nouns, verbs)) if (!accepted.has(norm(v)) && !missing.some((m) => norm(m) === norm(v))) missing.push(v);
        if (missing.length === 0) continue;
        problems.push({
          rule: RELATIVE_ACCEPT_RULE, file, id: ex.id,
          message: `accept has a relative clause but not its other correct forms: add ${missing.map((m) => `"${m}"`).join(", ")}. Who and that are both right for people, which and that for things, and an object pronoun can be left out ("the cake Rose made"); the grader does not swap them.`,
        });
      }
    }
  }
  return problems;
}
