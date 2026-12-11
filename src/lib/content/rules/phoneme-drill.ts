// Rule "phoneme-drill" (ERROR): the sound drill files content/drills/phoneme-<code>.json (docs/CONTENT_SCHEMA.md "คลังบทฝึกเสียง").
// - files: the code is declared by a lesson's phoneme_intro with the same sound; >= 24 items, >= 16 graded
//   (PHONEME_DRILL_MIN_ITEMS / _GRADED, why in src/lib/progress/config.ts); every item names the code in `phonemes`; an id is
//   p<code>-<kind of its type>-NN. Repo-wide id uniqueness and the answer checks are checkContent's (validate.ts).
// - words: a pair word, a choice and a one-word repeat need IPA: a vocab entry (course bank or bonus deck) or the file's
//   glossary; a word of a sentence (audioText, a longer repeat) is a headword or an inflected form (`forms`) of an entry, or a
//   glossary word; a repeat of more than one word carries its own `ipa`. A glossary word is not a vocab headword and is used.
// - the sound: drill-sound.ts, the one place that reads `ipa`, `ipaUk` (a vowel the UK IPA writes with another symbol) and
//   `alsoIpa` (more clusters of the same lesson); the header is checked against the lessons' example words there.
// - pairs and listen items: a pair practises the file's sound in the US and in the UK IPA (drill-sound pairProblems: one phoneme
//   = differ by exactly one sound, swapped with a `contrast` sound when the file lists them, or inserted / deleted; a sequence =
//   the same word except in its place); a listen item's answer is said in its audio, some choice has the sound, and when the
//   question names the sound the answer has it in both accents and no other choice has it in either.
// - copies: no word pair, audio or repeat text twice in a file; no item identical to a lesson or checkpoint exercise.
// - shared: the lesson sound checks (pronunciation, phoneme-tags' tag sounds, sound-words, word-blocklist) run on the drill
//   files through a view where the drill is one pronunciation section and the bank also holds the bonus decks and the
//   glossary; only problems in drill files are kept, under those rules' own names.
import { isRetryable } from "@/lib/answers/grade";
import { PHONEME_DRILL_ANSWER_BAND, PHONEME_DRILL_BALANCE_MIN_ITEMS, PHONEME_DRILL_MAX_SAME_INDEX, PHONEME_DRILL_MIN_GRADED, PHONEME_DRILL_MIN_ITEMS } from "@/lib/progress/config";
import type { LoadedPhonemeDrill, Problem } from "../loader";
import { PHONEME_DRILL_KINDS, phonemeDrillIdKind, type Exercise, type PhonemeDrill, type PhonemeDrillExercise, type VocabItem } from "../schema";
import type { RuleContext, Unit } from "./context";
import { endingStatus, fakeEndingMessage, spellingRelated } from "./drill-ending";
import { drillSound, hasSound, headerProblems, namesSound, pairProblems, soundLabel, type DrillSound, type Ipa } from "./drill-sound";
import { checkPhonemeTagSounds } from "./phoneme-tags";
import { checkPronunciation, namedIpaSymbols } from "./pronunciation";
import { checkSoundWords } from "./sound-words";
import { checkWordBlocklist } from "./word-blocklist";

export const PHONEME_DRILL_RULE = "phoneme-drill";

export type Lexicon = { ipa: (word: string) => Ipa[] | null; known: (word: string) => boolean; headword: (word: string) => boolean };

const symbolOf = (d: PhonemeDrill) => namedIpaSymbols(d.ipa)[0] ?? d.ipa;
const problem = (file: string, id: string | undefined, message: string): Problem => ({ rule: PHONEME_DRILL_RULE, file, id, message });
const lower = (s: string) => s.trim().toLowerCase();
/** Word tokens, lower-case, clitics ('s 're 've 'll 'd 'm) dropped. */
export const tokens = (text: string): string[] => (text.toLowerCase().replace(/’/g, "'").match(/[a-z]+(?:'[a-z]+)*/g) ?? []).map((t) => t.replace(/'(s|re|ve|ll|d|m)$/, ""));
/** Tokens that are not names: a capitalised word that does not start a sentence is a name (Sam, Ann). */
function sentenceWords(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/[A-Za-z]+(?:['’][A-Za-z]+)*/g)) {
    const before = text.slice(0, m.index).trimEnd();
    const starts = before === "" || /[.!?]$/.test(before);
    if (/^[A-Z]/.test(m[0]) && !starts) continue;
    out.push(...tokens(m[0]));
  }
  return out;
}

export function lexicon(ctx: RuleContext, drill: PhonemeDrill): Lexicon {
  const ipa = new Map<string, Ipa[]>();
  const forms = new Set<string>();
  for (const { item } of [...ctx.bank.values(), ...ctx.bonus.values()]) {
    const k = lower(item.word);
    ipa.set(k, [...(ipa.get(k) ?? []), item.ipa]);
    for (const f of Object.values(item.forms ?? {})) for (const t of tokens(f)) forms.add(t);
  }
  const headword = (w: string) => ipa.has(lower(w));
  const gloss = drill.glossary ?? {};
  return {
    headword,
    ipa: (w) => ipa.get(lower(w)) ?? (gloss[lower(w)] ? [gloss[lower(w)].ipa] : null),
    known: (w) => headword(w) || forms.has(lower(w)) || lower(w) in gloss,
  };
}

/** Symbols of each phoneme code, from the phoneme_intro items of the lessons (the same source as phoneme-tags). */
function codeSymbols(ctx: RuleContext): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const { lesson } of ctx.lessons) {
    for (const s of lesson.sections) {
      for (const e of s.exercises) {
        if (e.type !== "phoneme_intro") continue;
        const set = out.get(e.phoneme) ?? new Set<string>();
        for (const sym of namedIpaSymbols(e.ipa)) set.add(sym);
        out.set(e.phoneme, set);
      }
    }
  }
  return out;
}

/** The bank IPA (course bank and bonus decks) of the example words of each code's phoneme_intro items. */
function exampleIpas(ctx: RuleContext): Map<string, { word: string; ipa: Ipa }[]> {
  const ipa = new Map<string, Ipa[]>();
  for (const { item } of [...ctx.bank.values(), ...ctx.bonus.values()]) ipa.set(lower(item.word), [...(ipa.get(lower(item.word)) ?? []), item.ipa]);
  const out = new Map<string, { word: string; ipa: Ipa }[]>();
  for (const { lesson } of ctx.lessons) {
    for (const s of lesson.sections) {
      for (const e of s.exercises) {
        if (e.type !== "phoneme_intro") continue;
        const list = out.get(e.phoneme) ?? [];
        for (const word of e.examples) for (const i of ipa.get(lower(word)) ?? []) list.push({ word, ipa: i });
        out.set(e.phoneme, list);
      }
    }
  }
  return out;
}

export function checkPhonemeDrillFiles(ctx: RuleContext): Problem[] {
  const out: Problem[] = [];
  const symbols = codeSymbols(ctx);
  const examples = exampleIpas(ctx);
  for (const { file, drill } of ctx.drills) {
    const code = drill.phoneme;
    const declared = symbols.get(code);
    if (!declared) out.push(problem(file, undefined, `no lesson has a phoneme_intro with phoneme "${code}", so attempts are never tagged phoneme:${code} and this drill can never be offered. Use the code of the sound as the lessons write it.`));
    else if (!declared.has(symbolOf(drill))) out.push(problem(file, undefined, `ipa ${drill.ipa} is not the sound of "${code}" in the lessons (${[...declared].map((s) => `/${s}/`).join(" ")}).`));
    else for (const m of headerProblems(drill, declared, examples.get(code) ?? [])) out.push(problem(file, undefined, m));
    const graded = drill.exercises.filter((e) => isRetryable(e.type)).length;
    if (drill.exercises.length < PHONEME_DRILL_MIN_ITEMS) out.push(problem(file, undefined, `${drill.exercises.length} items; a sound drill file needs at least ${PHONEME_DRILL_MIN_ITEMS} (a drill of 8-12 and a retest of 8 that never repeats it).`));
    if (graded < PHONEME_DRILL_MIN_GRADED) out.push(problem(file, undefined, `${graded} graded items (minimal_pair, listen_choose); a sound drill file needs at least ${PHONEME_DRILL_MIN_GRADED} so the retest of 8 is drawn from at least 16 and changes from day to day.`));
    for (const ex of drill.exercises) {
      if (!ex.phonemes.includes(code)) out.push(problem(file, ex.id, `phonemes ${JSON.stringify(ex.phonemes)} must include "${code}", the file's sound: the attempt's phoneme tags come from it.`));
      const id = phonemeDrillIdKind(ex.id);
      const kind = PHONEME_DRILL_KINDS[ex.type];
      if (id?.code !== code) out.push(problem(file, ex.id, `an id in this file starts with p${code}- (p<code>-<kind>-NN)`));
      else if (id.kind !== kind) out.push(problem(file, ex.id, `a ${ex.type} id is p${code}-${kind}-NN`));
    }
  }
  return out;
}

/** The words an item names on its buttons or as a one-word text: they need IPA. And the words of its sentences: they need to be known. */
function wordsOf(ex: PhonemeDrillExercise): { needIpa: string[]; sentence: string[] } {
  switch (ex.type) {
    case "minimal_pair": return { needIpa: ex.pairs.flatMap((p) => [p.a, p.b]).flatMap(tokens), sentence: [] };
    case "listen_choose": return { needIpa: ex.choices.flatMap(tokens), sentence: sentenceWords(ex.audioText) };
    case "repeat_after_me": {
      const ws = sentenceWords(ex.text);
      return tokens(ex.text).length === 1 && !ex.ipa ? { needIpa: ws, sentence: [] } : { needIpa: [], sentence: ws };
    }
  }
}

/** A pair word or a listen choice: one word, letters only (a choice may carry a clitic: father's). */
const ONE_WORD = /^[A-Za-z]+(?:['’](?:s|re|ve|ll|d|m))?$/;
function oneWordFields(ex: PhonemeDrillExercise): string[] {
  if (ex.type === "minimal_pair") return ex.pairs.flatMap((p) => [p.a, p.b]).filter((w) => !/^[A-Za-z]+$/.test(w.trim()));
  if (ex.type === "listen_choose") return ex.choices;
  return [];
}

export function checkPhonemeDrillWords(ctx: RuleContext): Problem[] {
  const out: Problem[] = [];
  for (const { file, drill } of ctx.drills) {
    const lex = lexicon(ctx, drill);
    const used = new Set<string>();
    for (const ex of drill.exercises) {
      const { needIpa, sentence } = wordsOf(ex);
      const notOne = oneWordFields(ex).filter((w) => !ONE_WORD.test(w.trim()));
      if (notOne.length) out.push(problem(file, ex.id, `${notOne.map((w) => `"${w}"`).join(", ")} must be one word (letters only; a choice may end in 's): the sound checks read the IPA of exactly one word.`));
      for (const w of [...needIpa, ...sentence]) used.add(w);
      const noIpa = [...new Set(needIpa.filter((w) => !lex.ipa(w)))];
      const unknown = [...new Set(sentence.filter((w) => !lex.known(w)))];
      if (noIpa.length) out.push(problem(file, ex.id, `${noIpa.map((w) => `"${w}"`).join(", ")} ${noIpa.length === 1 ? "has" : "have"} no vocab entry, so the sound cannot be checked: add the word to the file's glossary with its US and UK IPA and a Thai meaning, or use a word of the vocab bank.`));
      if (unknown.length) out.push(problem(file, ex.id, `${unknown.map((w) => `"${w}"`).join(", ")} ${unknown.length === 1 ? "is" : "are"} neither a vocab entry nor one of its forms: add ${unknown.length === 1 ? "it" : "them"} to the glossary, or use known words.`));
      if (ex.type === "repeat_after_me" && tokens(ex.text).length > 1 && !ex.ipa) out.push(problem(file, ex.id, `a repeat of more than one word needs its own ipa (the sound is checked against it).`));
    }
    for (const word of Object.keys(drill.glossary ?? {})) {
      if (lex.headword(word)) out.push(problem(file, undefined, `glossary "${word}" has a vocab entry: remove it from the glossary (the entry's IPA is used).`));
      else if (!used.has(word)) out.push(problem(file, undefined, `glossary "${word}" is not used by any item: remove it.`));
    }
  }
  return out;
}

export function checkPhonemeDrillPairs(ctx: RuleContext): Problem[] {
  const out: Problem[] = [];
  for (const { file, drill } of ctx.drills) {
    const lex = lexicon(ctx, drill);
    const sound = drillSound(drill);
    const label = soundLabel(sound);
    for (const ex of drill.exercises) {
      if (ex.type === "minimal_pair") {
        ex.pairs.forEach((p, n) => {
          const a = lex.ipa(p.a);
          const b = lex.ipa(p.b);
          if (!a || !b) return; // reported by the words check
          const fakes = sound.ending ? [p.a, p.b].filter((w) => endingStatus(w, sound, lex.ipa) === "fake") : [];
          if (fakes.length) {
            out.push(problem(file, ex.id, `pairs[${n}] "${p.a}" - "${p.b}": ${fakes.map((w) => fakeEndingMessage(w, sound.targets[0].us)).join(" ")}`));
            return;
          }
          const why = pairProblems(sound, a, b, [p.a, p.b]);
          if (why.length === 0 && sound.ending && !spellingRelated(p.a, p.b)) why.push(`by spelling they are not a stem and the stem + the ending (-s, -es, -d, -ed), nor two endings of one stem`);
          const rule = sound.sequence
            ? `A pair of this file must be the same word in both accents except for ${label}${sound.ending ? " at the end (there or not)" : " (one of its sounds dropped or swapped, or /ə/ put between two of them)"}.`
            : `A pair of this file must differ by exactly one sound, ${label}, in both accents.`;
          if (why.length) out.push(problem(file, ex.id, `pairs[${n}] "${p.a}" - "${p.b}": ${why.join("; ")}. ${rule}`));
        });
      }
      if (ex.type === "listen_choose") {
        const answer = ex.choices[ex.answer];
        if (answer === undefined) continue; // reported by checkContent
        const audio = ` ${tokens(ex.audioText).join(" ")} `;
        if (!audio.includes(` ${tokens(answer).join(" ")} `)) {
          out.push(problem(file, ex.id, `the answer "${answer}" is not said in audioText "${ex.audioText}".`));
          continue;
        }
        const has = (choice: string, every: boolean) => hasChoice(lex, sound, choice, every);
        const fakes = sound.ending ? ex.choices.filter((c) => tokens(c).some((t) => endingStatus(t, sound, lex.ipa) === "fake")) : [];
        if (fakes.length) {
          out.push(problem(file, ex.id, fakes.map((c) => fakeEndingMessage(c, sound.targets[0].us)).join(" ")));
          continue;
        }
        if (namesSound(`${ex.question.en} ${ex.question.th}`, sound)) {
          const others = ex.choices.filter((c, i) => i !== ex.answer && has(c, false) === true);
          if (has(answer, true) === false) out.push(problem(file, ex.id, `the question asks for ${label} but the answer "${answer}" has no ${label} (it must have it in the US and the UK IPA).`));
          else if (others.length) out.push(problem(file, ex.id, `the question asks for ${label} and ${others.map((c) => `"${c}"`).join(", ")} also has ${label} (in the US or the UK IPA): only the answer may.`));
        } else if (ex.choices.every((c) => has(c, false) === false)) {
          out.push(problem(file, ex.id, `no choice has ${label}, so the item does not practise the file's sound.`));
        }
      }
    }
  }
  return out;
}

/** What an item asks, without its id, instruction, tags and difficulty: two items with the same key are the same question. */
export function contentKey(ex: Exercise | PhonemeDrillExercise): string {
  switch (ex.type) {
    case "minimal_pair": return `minimal_pair|${ex.pairs.map((p) => `${lower(p.a)}/${lower(p.b)}/${p.answer}`).sort().join(",")}`;
    case "listen_choose": return `listen_choose|${lower(ex.audioText)}|${lower(ex.question.en)}|${ex.choices.map(lower).join(",")}|${ex.answer}`;
    case "repeat_after_me": return `repeat_after_me|${lower(ex.text)}`;
    default: return `${ex.type}|${ex.id}`;
  }
}

export function checkPhonemeDrillCopies(ctx: RuleContext): Problem[] {
  const out: Problem[] = [];
  const lessonKeys = new Map<string, string>();
  for (const u of ctx.units) for (const s of u.sections) for (const e of s.exercises) if (!lessonKeys.has(contentKey(e))) lessonKeys.set(contentKey(e), e.id);
  for (const { file, drill } of ctx.drills) {
    const seen = new Map<string, string>(); // what the item asks -> first id
    for (const ex of drill.exercises) {
      const lesson = lessonKeys.get(contentKey(ex));
      if (lesson) {
        out.push(problem(file, ex.id, `the same item as lesson exercise ${lesson}: a drill must practise with new items (change a word or the answer).`));
        continue;
      }
      const keys =
        ex.type === "minimal_pair" ? ex.pairs.map((p) => `pair|${[lower(p.a), lower(p.b)].sort().join("/")}`)
        : ex.type === "listen_choose" ? [`audio|${lower(ex.audioText)}`]
        : [`say|${lower(ex.text).replace(/[.!?]+$/, "")}`];
      const twice = keys.find((k) => seen.has(k));
      if (twice) {
        out.push(problem(file, ex.id, `repeats ${seen.get(twice)} (${twice.replace("|", " ")}): a drill and the retest of the same day must not ask the same thing twice.`));
        continue;
      }
      for (const k of keys) seen.set(k, ex.id);
    }
  }
  return out;
}

/** A vocab entry made from a glossary word, so the lesson rules that read `ctx.bank` see its IPA. */
const glossEntry = (word: string, g: { ipa: Ipa; th: string }): VocabItem => ({
  id: `v-${word}`, word, pos: "glossary", oxford: { list: "none", level: "A1" }, ipa: g.ipa, th: g.th, topics: ["communication"], examples: [{ en: word, th: g.th }],
});

/** The drill files as pronunciation units, the bank with the bonus decks and each file's glossary. */
function drillView(ctx: RuleContext, d: LoadedPhonemeDrill): RuleContext {
  const bank = new Map(ctx.bank);
  for (const [id, e] of ctx.bonus) if (!bank.has(id)) bank.set(id, e);
  for (const [word, g] of Object.entries(d.drill.glossary ?? {})) bank.set(`gloss:${word}`, { item: glossEntry(word, g), file: d.file });
  const unit: Unit = { file: d.file, day: 0, kind: "drill", doc: d.drill, sections: [{ skill: "pronunciation", title: d.drill.title, exercises: d.drill.exercises }] };
  return { lessons: ctx.lessons, checkpoints: [], units: [unit], bank, bonus: new Map(), taughtIn: new Map(), drills: [], pictures: [] };
}

export function checkPhonemeDrillShared(ctx: RuleContext): Problem[] {
  return ctx.drills.flatMap((d) => {
    const view = drillView(ctx, d);
    return [checkPronunciation, checkPhonemeTagSounds, checkSoundWords, checkWordBlocklist].flatMap((rule) => rule(view)).filter((p) => p.file === d.file);
  });
}

/**
 * Whether a choice has the sound (`every`: as the answer of "which word has the sound"; otherwise as a distractor or in the
 * balance count); null when the IPA of one of its words is unknown. An ending file asks for the ending itself (drill-ending.ts):
 * watches has /ɪz/, his does not.
 */
function hasChoice(lex: Lexicon, sound: DrillSound, choice: string, every: boolean): boolean | null {
  const words = tokens(choice);
  const ipas = words.map((t) => lex.ipa(t));
  if (ipas.length === 0 || ipas.some((x) => !x)) return null; // unknown: reported by the words check
  if (sound.ending) return words.some((w) => endingStatus(w, sound, lex.ipa) === "ending");
  return hasSound(ipas.filter((x): x is Ipa[] => x !== null), sound, every);
}
/** Whether a word has the sound in its US or UK IPA, for the balance count; null when its IPA is unknown. */
function hasSoundOf(lex: Lexicon, drill: PhonemeDrill) {
  const sound = drillSound(drill);
  return (word: string): boolean | null => hasChoice(lex, sound, word, false);
}
const pct = (n: number, of: number) => Math.round((n / of) * 100);
const inBand = (n: number, of: number) => n >= of * PHONEME_DRILL_ANSWER_BAND[0] - 1e-9 && n <= of * PHONEME_DRILL_ANSWER_BAND[1] + 1e-9;

/**
 * Answer balance, so that a guessing strategy ("always tap the th word", "always the second choice") does not pass a retest:
 * - pairs: of all minimal_pair answers in the file, 35%-65% are the word WITH the sound; an item of 2+ pairs has answers on
 *   both sides (with and without the sound) and on both letters (a and b);
 * - listen_choose (4+ items): no answer index holds more than 50% (the player shows choices in file order, no shuffle);
 * - "which word do you hear" items (listen_choose whose question does not name the sound, 4+): 35%-65% of the answers are
 *   the word with the sound.
 */
export function checkPhonemeDrillBalance(ctx: RuleContext): Problem[] {
  const out: Problem[] = [];
  const [lo, hi] = PHONEME_DRILL_ANSWER_BAND.map((x) => Math.round(x * 100));
  for (const { file, drill } of ctx.drills) {
    const lex = lexicon(ctx, drill);
    const sound = drillSound(drill);
    const sym = soundLabel(sound);
    const has = hasSoundOf(lex, drill);
    let pairs = 0;
    let target = 0;
    for (const ex of drill.exercises) {
      if (ex.type !== "minimal_pair") continue;
      const sides = ex.pairs.map((p) => has(p[p.answer]));
      for (const side of sides) if (side !== null) {
        pairs += 1;
        if (side) target += 1;
      }
      if (ex.pairs.length < 2) continue;
      const why: string[] = [];
      if (sides.every((x) => x === true)) why.push(`all ${ex.pairs.length} answers are the word with ${sym}`);
      else if (sides.every((x) => x === false)) why.push(`all ${ex.pairs.length} answers are the word without ${sym}`);
      if (ex.pairs.every((p) => p.answer === ex.pairs[0].answer)) why.push(`all answers are on the same letter "${ex.pairs[0].answer}"`);
      if (why.length) out.push(problem(file, ex.id, `${why.join(" and ")}: an item of several pairs mixes them, so a guess cannot pass it.`));
    }
    if (pairs > 0 && !inBand(target, pairs)) {
      out.push(problem(file, undefined, `${target} of ${pairs} minimal-pair answers (${pct(target, pairs)}%) are the word with ${sym}; keep it between ${lo}% and ${hi}% so "always pick the word with ${sym}" does not pass a retest.`));
    }
    const listens = drill.exercises.filter((e) => e.type === "listen_choose");
    if (listens.length >= PHONEME_DRILL_BALANCE_MIN_ITEMS) {
      const byIndex = new Map<number, number>();
      for (const e of listens) byIndex.set(e.answer, (byIndex.get(e.answer) ?? 0) + 1);
      for (const [index, n] of [...byIndex].sort((x, y) => x[0] - y[0])) {
        if (n > listens.length * PHONEME_DRILL_MAX_SAME_INDEX) out.push(problem(file, undefined, `answer index ${index} is the answer of ${n} of ${listens.length} listen_choose items (${pct(n, listens.length)}%); at most 50%, because the player shows the choices in file order.`));
      }
      const hear = listens.filter((e) => !namesSound(`${e.question.en} ${e.question.th}`, sound));
      const sides = hear.map((e) => has(e.choices[e.answer] ?? "")).filter((x): x is boolean => x !== null);
      const withSound = sides.filter(Boolean).length;
      if (sides.length >= PHONEME_DRILL_BALANCE_MIN_ITEMS && !inBand(withSound, sides.length)) {
        out.push(problem(file, undefined, `${withSound} of ${sides.length} "which word do you hear" answers (${pct(withSound, sides.length)}%) are the word with ${sym}; keep it between ${lo}% and ${hi}%.`));
      }
    }
  }
  return out;
}
