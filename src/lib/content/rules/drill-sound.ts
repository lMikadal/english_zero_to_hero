// The sound of a sound drill file (docs/CONTENT_SCHEMA.md "คลังบทฝึกเสียง"): the ONE place the phoneme-drill checks read it
// (code-vs-lesson, pairs, "which word has the sound", answer balance).
// - targets: `ipa` in the US IPA with `ipaUk` in the UK IPA (the same symbol when there is no ipaUk), then each `alsoIpa`
//   (the same in both accents). A pair or an answer must be about ONE target in both accents.
// - a SEQUENCE file: `ipa` is two or more phonemes. A CLUSTER has no vowel (/st/, /ld/, /θr/); an ENDING has one (/ɪz/, /ɪd/).
// - pairs of a single-phoneme file: oneSoundChange, the sound swapped (with a contrast sound when the file lists them),
//   inserted or deleted (unchanged). Pairs of a sequence file: see sequenceSides.
import type { PhonemeDrill } from "../schema";
import { PHONEME_DRILL_IPAUK_MAJORITY, PHONEME_DRILL_IPAUK_MIN_WORDS } from "@/lib/progress/config";
import { oneSoundChange, sounds, VOWEL } from "./minimal-pair-accents";
import { ipaContains, ipaTokens, namedIpaSymbols } from "./pronunciation";

export const ACCENTS = ["us", "uk"] as const;
export type Accent = (typeof ACCENTS)[number];
export type Ipa = Record<Accent, string>;
/** One sound of a file, its phonemes joined per accent: { us: "ɑː", uk: "ɒ" }, { us: "st", uk: "st" }. */
export type Target = Ipa;
export type DrillSound = {
  targets: Target[];
  sequence: boolean;
  /** A sequence with a vowel: an ending (/ɪz/, /ɪd/), judged as a whole at the end of a word. */
  ending: boolean;
  /** The contrast sounds, joined phonemes; null when the file lists none (any swap is allowed). */
  contrast: string[] | null;
  /** The contrast list as the file writes it, for messages. */
  contrastText: string;
};
type Side = "a" | "b";

/** The phonemes of a symbol between slashes ("/ɑː/" -> ["ɑː"], "/st/" -> ["s", "t"]). */
export const symbolTokens = (s: string): string[] => ipaTokens(namedIpaSymbols(s)[0] ?? s);
const joined = (s: string) => symbolTokens(s).join("");

export function drillSound(d: PhonemeDrill): DrillSound {
  const main = symbolTokens(d.ipa);
  const sequence = main.length > 1;
  return {
    targets: [{ us: main.join(""), uk: d.ipaUk ? joined(d.ipaUk) : main.join("") }, ...(d.alsoIpa ?? []).map((s) => ({ us: joined(s), uk: joined(s) }))],
    sequence,
    ending: sequence && main.some((t) => VOWEL.test(t)),
    contrast: d.contrast?.map(joined) ?? null,
    contrastText: JSON.stringify(d.contrast ?? []),
  };
}

export const targetLabel = (t: Target): string => (t.us === t.uk ? `/${t.us}/` : `/${t.us}/ (UK /${t.uk}/)`);
/** "/θ/", "/ɑː/ (UK /ɒ/)", "/st/, /sk/ or /sp/". */
export function soundLabel(s: DrillSound): string {
  const l = s.targets.map(targetLabel);
  return l.length === 1 ? l[0] : `${l.slice(0, -1).join(", ")} or ${l[l.length - 1]}`;
}

/** Whether an IPA token is the sound (an r-coloured US vowel "ɑːr" is the vowel "ɑː" too). */
export const isSound = (token: string | null, sym: string) => token !== null && (token === sym || token === `${sym}r`);

const same = (x: string[], y: string[]) => x.length === y.length && x.every((t, i) => t === y[i]);

/**
 * What may stand in the place of the sequence `seq` in the other word of a pair:
 * - a cluster: the cluster with ONE of its sounds dropped (st -> t, s), with ONE swapped for a sound of the contrast list (no
 *   swap when the file lists none: stop - slop is not a /st/ pair), or with /ə/ put between two of its sounds (sp -> səp: sport - support);
 * - an ending: nothing (watches - watch), or a one-sound ending of the contrast list (watches - watched with /t/).
 */
function fits(seq: string[], t: string[], sound: DrillSound): boolean {
  if (sound.ending) return t.length === 0 || (t.length === 1 && sound.contrast !== null && sound.contrast.includes(t[0]));
  const n = seq.length;
  if (t.length === n - 1) return seq.some((_, k) => same(t, [...seq.slice(0, k), ...seq.slice(k + 1)]));
  if (t.length === n) {
    const diff = seq.map((s, k) => (s === t[k] ? -1 : k)).filter((k) => k >= 0);
    return diff.length === 1 && sound.contrast !== null && sound.contrast.includes(t[diff[0]]);
  }
  if (t.length === n + 1) return seq.slice(1).some((_, j) => same(t, [...seq.slice(0, j + 1), "ə", ...seq.slice(j + 1)]));
  return false;
}

/**
 * The side(s) of a pair (a, b; IPA of one accent) whose word has the sequence when the two words are the SAME except in its place:
 * the word W holds the sequence at i (an ending: at the end of W), the other word is W's sounds before i, then what fits (see
 * `fits`), then W's sounds after the sequence. Sounds are counted as minimal-pair-accents counts them (`sounds`).
 */
function sequenceSides(seq: string[], aIpa: string, bIpa: string, sound: DrillSound): Side[] {
  const out: Side[] = [];
  const A = sounds(aIpa);
  const B = sounds(bIpa);
  for (const [W, V, side] of [[A, B, "a"], [B, A, "b"]] as const) {
    for (let i = 0; i + seq.length <= W.length; i++) {
      if (!same(W.slice(i, i + seq.length), seq)) continue;
      if (sound.ending && i + seq.length !== W.length) continue;
      const before = W.slice(0, i);
      const after = W.slice(i + seq.length);
      if (V.length < before.length + after.length) continue;
      if (!same(V.slice(0, i), before) || !same(V.slice(V.length - after.length), after)) continue;
      if (fits(seq, V.slice(i, V.length - after.length), sound) && !out.includes(side)) out.push(side);
    }
  }
  return out;
}

/**
 * The sounds a pair contrasts in one accent, for rule phoneme-drill-instruction; null when the pair is not a pair of this target.
 * One phoneme: the other sound of a swap ([/z/] in price - prize), or the file's sound when it is put in or left out (four - force:
 * [/s/]). A cluster: the dropped sound ([/l/] in wild - wide), the swapped-out sound and its contrast sound ([/t/, /d/]), or /ə/.
 * An ending: the whole ending ([/ɪz/]), plus the one-sound ending it is swapped for ([/ɪz/, /t/] in watches - watched).
 * An r-coloured vowel counts as the vowel (ɑːr is ɑː).
 */
export function contrastedSounds(sound: DrillSound, sym: string, x: string, y: string): string[] | null {
  const plain = (t: string) => (t.length > 1 && t.endsWith("r") && VOWEL.test(t) ? t.slice(0, -1) : t);
  if (!sound.sequence) {
    const c = oneSoundChange(x, y);
    if (!c || (!isSound(c.from, sym) && !isSound(c.to, sym))) return null;
    const other = isSound(c.from, sym) ? c.to : c.from;
    return [plain(other ?? sym)];
  }
  if (severalWords(x) || severalWords(y)) return null;
  const seq = ipaTokens(sym);
  const A = sounds(x);
  const B = sounds(y);
  for (const [W, V] of [[A, B], [B, A]] as const) {
    for (let i = 0; i + seq.length <= W.length; i++) {
      if (!same(W.slice(i, i + seq.length), seq) || (sound.ending && i + seq.length !== W.length)) continue;
      const after = W.slice(i + seq.length);
      if (V.length < i + after.length || !same(V.slice(0, i), W.slice(0, i)) || !same(V.slice(V.length - after.length), after)) continue;
      const t = V.slice(i, V.length - after.length);
      if (!fits(seq, t, sound)) continue;
      if (sound.ending) return [sym, ...t];
      if (t.length === seq.length - 1) return [seq.find((_, k) => same(t, [...seq.slice(0, k), ...seq.slice(k + 1)])) ?? sym];
      if (t.length === seq.length) {
        const k = seq.findIndex((s, j) => s !== t[j]);
        return [seq[k], t[k]];
      }
      return ["ə"];
    }
  }
  return null;
}

/** An IPA string of more than one word ("this is" /ðɪs ɪz/): a sequence file never matches across the word boundary. */
export const severalWords = (ipa: string): boolean => /\s/.test(ipa.replace(/\//g, " ").trim());

/** One target, one accent: the side whose word has the sound, or why the pair is not about it. */
function verdict(sound: DrillSound, sym: string, x: string, y: string, accent: Accent): { sides: Side[] } | { why: string } {
  const A = accent.toUpperCase();
  if (sound.sequence) {
    const sides = sequenceSides(ipaTokens(sym), x, y, sound);
    if (sides.length) return { sides };
    const how = sound.ending
      ? `the ending /${sym}/ at the end of one word and nothing${sound.contrast ? ` or a one-sound ending of contrast ${sound.contrastText}` : ""} in the other`
      : `/${sym}/ in one word, and in the other one of its sounds dropped,${sound.contrast ? ` swapped with a contrast sound ${sound.contrastText},` : ""} or /ə/ put between two of them`;
    return { why: `in the ${A} IPA (${x} vs ${y}) they are not the same word except for ${how}` };
  }
  const c = oneSoundChange(x, y);
  if (!c) return { why: `they do not differ by exactly one sound in the ${A} IPA (${x} vs ${y})` };
  if (!isSound(c.from, sym) && !isSound(c.to, sym)) return { why: `the one sound they differ by in the ${A} IPA (${x} vs ${y}) is not /${sym}/` };
  const aHas = isSound(c.from, sym);
  const other = aHas ? c.to : c.from;
  if (other !== null && sound.contrast && !sound.contrast.some((t) => isSound(other, t))) return { why: `in the ${A} IPA it swaps /${sym}/ with /${other}/, which is not in contrast ${sound.contrastText}` };
  return { sides: [aHas ? "a" : "b"] };
}

/**
 * Why a pair (the IPA entries of word a and of word b) does not practise the file's sound; [] when it does. It must, with ONE entry
 * of each word (homographs may not mix entries per accent) and ONE target, pass in the US IPA (the target's US symbol) and in the
 * UK IPA (its UK symbol), and the word with the sound must be the same word in both accents. The reasons are those of the first
 * entries and the file's main sound.
 */
export function pairProblems(sound: DrillSound, a: Ipa[], b: Ipa[], words: [string, string] = ["a", "b"]): string[] {
  if (sound.sequence) {
    const multi = ([[words[0], a], [words[1], b]] as const).filter(([w, list]) => /\s/.test(w.trim()) || list.some((i) => severalWords(i.us) || severalWords(i.uk)));
    if (multi.length) return multi.map(([w, list]) => `"${w}" is several words (${list[0].us}): a sequence is judged inside one word, never across a word boundary`);
  }
  let first: string[] | null = null;
  for (const x of a) {
    for (const y of b) {
      for (const t of sound.targets) {
        const us = verdict(sound, t.us, x.us, y.us, "us");
        const uk = verdict(sound, t.uk, x.uk, y.uk, "uk");
        const why = [us, uk].flatMap((v) => ("why" in v ? [v.why] : []));
        if (why.length === 0 && "sides" in us && "sides" in uk) {
          if (us.sides.some((s) => uk.sides.includes(s))) return [];
          why.push(`the word with ${targetLabel(t)} is not the same word in the US and the UK IPA`);
        }
        first ??= why;
      }
    }
  }
  return first ?? [];
}

/**
 * Whether a choice (the IPA entries of each of its words) has the sound (not for ending files: see drill-ending.ts):
 * - `every` (the answer of "which word has the sound"): ONE entry of ONE word has a target's US symbol in its US IPA AND the same
 *   target's UK symbol in its UK IPA (no mixing of homograph entries or of words);
 * - otherwise (a choice that may not be a distractor, and the balance count): any symbol of any target, US or UK, in any accent
 *   of any entry (car has /ɑː/ in the US, bath has /ɑː/ in the UK: neither is a distractor of the hot vowel /ɑː/, UK /ɒ/).
 * A sequence never matches across a word boundary (ipaContains reads word by word; an entry of several words never has it).
 */
export function hasSound(ipas: Ipa[][], sound: DrillSound, every: boolean): boolean {
  const entries = ipas.flat().filter((i) => !sound.sequence || (!severalWords(i.us) && !severalWords(i.uk)));
  if (every) return entries.some((i) => sound.targets.some((t) => ipaContains(i.us, t.us) && ipaContains(i.uk, t.uk)));
  const symbols = [...new Set(sound.targets.flatMap((t) => [t.us, t.uk]))];
  return entries.some((i) => symbols.some((sym) => ipaContains(i.us, sym) || ipaContains(i.uk, sym)));
}

/** Whether a text names one of the file's sounds (/ɑː/ or /ɒ/; /st/ or /sk/). */
export const namesSound = (text: string, sound: DrillSound): boolean =>
  namedIpaSymbols(text).some((s) => sound.targets.some((t) => joined(s) === t.us || joined(s) === t.uk));

/**
 * The header against the lessons and the bank (rule phoneme-drill, "files"):
 * - ipaUk against the bank: the CHECKABLE example words of the code's own phoneme_intro items are those with a vocab entry whose US
 *   IPA has `ipa`'s symbol (a word without an entry is ignored). With ipaUk: at least PHONEME_DRILL_IPAUK_MIN_WORDS (2) checkable
 *   words, and at least PHONEME_DRILL_IPAUK_MAJORITY (2/3) of them have ipaUk in their UK IPA. Without ipaUk: when at least 2 are
 *   checkable and 2/3 of them LACK ipa's symbol in their UK IPA (hot /hɒt/, box /bɒks/), the file is told to declare ipaUk. A clear
 *   majority, not every word, so one later example (dance and bath under ae, father under aa) cannot flip a file. ipaUk differs from ipa;
 * - alsoIpa: only in a sequence file, each a sequence the code's lessons name.
 */
export function headerProblems(d: PhonemeDrill, declared: Set<string>, examples: { word: string; ipa: Ipa }[]): string[] {
  const out: string[] = [];
  const sound = drillSound(d);
  const t = sound.targets[0];
  if (d.ipaUk && joined(d.ipaUk) === t.us) out.push(`ipaUk ${d.ipaUk} is the same as ipa: leave it out (it is only for a sound the bank writes with another symbol in the UK IPA).`);
  else {
    const words = [...new Set(examples.map((e) => e.word.toLowerCase()))];
    const checkable = words.flatMap((w) => {
      const withUs = examples.filter((e) => e.word.toLowerCase() === w && ipaContains(e.ipa.us, t.us));
      return withUs.length ? [{ word: w, entries: withUs, ok: withUs.some((e) => ipaContains(e.ipa.uk, t.uk)) }] : [];
    });
    const bad = checkable.filter((c) => !c.ok);
    const n = checkable.length;
    const list = bad.map((c) => `"${c.word}" (UK ${c.entries[0].ipa.uk})`).join(", ");
    if (d.ipaUk && n < PHONEME_DRILL_IPAUK_MIN_WORDS) {
      out.push(`only ${n} lesson example word(s) of "${d.phoneme}" with a vocab entry have /${t.us}/ in the US IPA: ipaUk ${d.ipaUk} needs at least ${PHONEME_DRILL_IPAUK_MIN_WORDS} to be checked against the bank.`);
    } else if (d.ipaUk && (n - bad.length) / n < PHONEME_DRILL_IPAUK_MAJORITY) {
      out.push(`these lesson examples of "${d.phoneme}" with /${t.us}/ in the US IPA do not have the UK symbol: ${list}; only ${n - bad.length} of ${n} have ipaUk ${d.ipaUk} in their UK IPA (at least 2/3 must): write the UK symbol the bank has.`);
    } else if (!d.ipaUk && n >= PHONEME_DRILL_IPAUK_MIN_WORDS && bad.length / n >= PHONEME_DRILL_IPAUK_MAJORITY) {
      const us = sounds(bad[0].entries[0].ipa.us);
      const uk = sounds(bad[0].entries[0].ipa.uk);
      const i = us.findIndex((x) => isSound(x, t.us));
      const hint = !sound.sequence && us.length === uk.length && i >= 0 ? `declare the UK symbol with "ipaUk": "/${uk[i]}/"` : `declare the UK symbol with "ipaUk"`;
      out.push(`the lesson examples of "${d.phoneme}" have /${t.us}/ in the US IPA but not in the UK IPA: ${list} (${bad.length} of ${n}); ${hint}, so every check reads the UK IPA with it.`);
    }
  }
  if (d.alsoIpa && !sound.sequence) out.push(`alsoIpa is only for a file whose ipa is a sequence of sounds (${d.ipa} is one sound).`);
  else {
    for (const s of d.alsoIpa ?? []) {
      if (symbolTokens(s).length < 2) out.push(`alsoIpa ${s} is one sound; alsoIpa lists sequences (clusters) the lesson teaches with ${d.ipa}.`);
      else if (joined(s) === t.us) out.push(`alsoIpa ${s} repeats ipa.`);
      else if (!declared.has(namedIpaSymbols(s)[0] ?? s)) out.push(`alsoIpa ${s} is not a sound of "${d.phoneme}" in the lessons (${[...declared].map((x) => `/${x}/`).join(" ")}).`);
    }
  }
  return out;
}
