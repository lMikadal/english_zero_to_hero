// The sound of a sound drill file (docs/CONTENT_SCHEMA.md "คลังบทฝึกเสียง"): the ONE place the phoneme-drill checks read it
// (code-vs-lesson, pairs, "which word has the sound", answer balance).
// - targets: `ipa` in the US IPA with `ipaUk` in the UK IPA (the same symbol when there is no ipaUk), then each `alsoIpa`
//   (the same in both accents). A pair or an answer must be about ONE target in both accents.
// - a SEQUENCE file: `ipa` is two or more phonemes. A CLUSTER has no vowel (/st/, /ld/, /θr/); an ENDING has one (/ɪz/, /ɪd/).
// - pairs of a single-phoneme file: oneSoundChange, the sound swapped (with a contrast sound when the file lists them),
//   inserted or deleted (unchanged). Pairs of a sequence file: see sequenceSides.
import type { PhonemeDrill } from "../schema";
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
 * - a cluster: the cluster with ONE of its sounds dropped (st -> t, s), with ONE swapped for a contrast sound (any sound when the
 *   file lists none), or with /ə/ put between two of its sounds (sp -> səp: sport - support);
 * - an ending: nothing (watches - watch), or a one-sound ending of the contrast list (watches - watched with /t/).
 */
function fits(seq: string[], t: string[], sound: DrillSound): boolean {
  if (sound.ending) return t.length === 0 || (t.length === 1 && sound.contrast !== null && sound.contrast.includes(t[0]));
  const n = seq.length;
  if (t.length === n - 1) return seq.some((_, k) => same(t, [...seq.slice(0, k), ...seq.slice(k + 1)]));
  if (t.length === n) {
    const diff = seq.map((s, k) => (s === t[k] ? -1 : k)).filter((k) => k >= 0);
    return diff.length === 1 && (sound.contrast === null || sound.contrast.includes(t[diff[0]]));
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

/** One target, one accent: the side whose word has the sound, or why the pair is not about it. */
function verdict(sound: DrillSound, sym: string, x: string, y: string, accent: Accent): { sides: Side[] } | { why: string } {
  const A = accent.toUpperCase();
  if (sound.sequence) {
    const sides = sequenceSides(ipaTokens(sym), x, y, sound);
    if (sides.length) return { sides };
    const how = sound.ending
      ? `the ending /${sym}/ at the end of one word and nothing${sound.contrast ? ` or a one-sound ending of contrast ${sound.contrastText}` : ""} in the other`
      : `/${sym}/ in one word, and in the other one of its sounds dropped, swapped${sound.contrast ? ` with a contrast sound ${sound.contrastText}` : ""} or with /ə/ put between two of them`;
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
export function pairProblems(sound: DrillSound, a: Ipa[], b: Ipa[]): string[] {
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
 * Whether a choice (the IPA entries of each of its words) has the sound: `every` = one target in a row in the US IPA (its US
 * symbol) AND the UK IPA (its UK symbol), the answer of "which word has the sound"; otherwise in either accent, a choice that
 * may not be a distractor (car has /ɑː/ in the US: not a distractor of the hot vowel).
 */
export function hasSound(ipas: Ipa[][], sound: DrillSound, every: boolean): boolean {
  const inAccent = (accent: Accent, sym: string) => ipas.some((list) => list.some((i) => ipaContains(i[accent], sym)));
  return sound.targets.some((t) => (every ? inAccent("us", t.us) && inAccent("uk", t.uk) : inAccent("us", t.us) || inAccent("uk", t.uk)));
}

/** Whether a text names one of the file's sounds (/ɑː/ or /ɒ/; /st/ or /sk/). */
export const namesSound = (text: string, sound: DrillSound): boolean =>
  namedIpaSymbols(text).some((s) => sound.targets.some((t) => joined(s) === t.us || joined(s) === t.uk));

/**
 * The header against the lessons and the bank (rule phoneme-drill, "files"):
 * - the example words of the code's phoneme_intro items that have `ipa`'s symbol in their US IPA must have the UK symbol (ipaUk, or
 *   ipa when there is none) in their UK IPA: the bank's /hɒt/ asks for "ipaUk": "/ɒ/", the bank's /kɑː/ forbids it; a declared
 *   ipaUk needs at least one such word, and differs from ipa;
 * - alsoIpa: only in a sequence file, each a sequence the code's lessons name.
 */
export function headerProblems(d: PhonemeDrill, declared: Set<string>, examples: { word: string; ipa: Ipa }[]): string[] {
  const out: string[] = [];
  const sound = drillSound(d);
  const t = sound.targets[0];
  if (d.ipaUk && joined(d.ipaUk) === t.us) out.push(`ipaUk ${d.ipaUk} is the same as ipa: leave it out (it is only for a sound the bank writes with another symbol in the UK IPA).`);
  else {
    const withUs = examples.filter((e) => ipaContains(e.ipa.us, t.us));
    const bad = withUs.filter((e) => !ipaContains(e.ipa.uk, t.uk));
    const list = bad.map((e) => `"${e.word}" (UK ${e.ipa.uk})`).join(", ");
    if (bad.length && d.ipaUk) out.push(`the lesson examples of "${d.phoneme}" with /${t.us}/ in the US IPA, ${list}, do not have ipaUk ${d.ipaUk} in the UK IPA: write the UK symbol the bank has.`);
    else if (bad.length) {
      const us = sounds(bad[0].ipa.us);
      const uk = sounds(bad[0].ipa.uk);
      const i = us.findIndex((x) => isSound(x, t.us));
      const hint = !sound.sequence && us.length === uk.length && i >= 0 ? `declare the UK symbol with "ipaUk": "/${uk[i]}/"` : `declare the UK symbol with "ipaUk"`;
      out.push(`the lesson examples of "${d.phoneme}" have /${t.us}/ in the US IPA but not in the UK IPA: ${list}; ${hint}, so every check reads the UK IPA with it.`);
    } else if (d.ipaUk && withUs.length === 0) out.push(`no lesson example word of "${d.phoneme}" with a vocab entry has /${t.us}/ in the US IPA, so ipaUk ${d.ipaUk} cannot be checked against the bank.`);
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
