// Rules on the items of the sound drill files (docs/CONTENT_SCHEMA.md "คลังบทฝึกเสียง", review of 2026-12-07):
// - "phoneme-drill-instruction": when a minimal_pair's instruction names IPA symbols (/…/), every pair of the item contrasts only
//   sounds it names (drill-sound contrastedSounds, read in the US IPA, as the lessons write sounds). Naming a sequence (/ld/, /ɪz/)
//   covers its own sounds and an inserted /ə/; a contrast sound it is swapped for must be named too. An instruction that names no
//   symbol is not judged (a machine cannot read Thai). Incident: 14 two-pair items whose instruction described one pair only.
// - "phoneme-drill-hard-finals" (sequence files): pairs whose contrast hangs on a weak final consonant, as a phone's voice says
//   it (hardFinalClass). An item holds at most one such pair; per file at most PHONEME_DRILL_HARD_B_MAX graded items with a B pair
//   and PHONEME_DRILL_HARD_C_MAX with a C pair (PHONEME_DRILL_HARD_C_MAX_BY_CODE: ld, whose core error is the final d).
// Severity: phoneme-drill-instruction follows PHONEME_DRILL_INSTRUCTION_SEVERITY (src/lib/progress/config.ts); hard-finals is an error.
import { PHONEME_DRILL_HARD_B_MAX, PHONEME_DRILL_HARD_C_MAX, PHONEME_DRILL_HARD_C_MAX_BY_CODE, PHONEME_DRILL_INSTRUCTION_SEVERITY } from "@/lib/progress/config";
import type { Problem } from "../loader";
import type { PhonemeDrillExercise } from "../schema";
import type { RuleContext } from "./context";
import { contrastedSounds, drillSound, pairProblems, severalWords, type Ipa } from "./drill-sound";
import { sounds } from "./minimal-pair-accents";
import { lexicon, tokens, type Lexicon } from "./phoneme-drill";
import { ipaTokens, namedIpaSymbols } from "./pronunciation";

export const PHONEME_DRILL_INSTRUCTION_RULE = "phoneme-drill-instruction";
export const PHONEME_DRILL_HARD_FINALS_RULE = "phoneme-drill-hard-finals";

export function checkPhonemeDrillInstructions(ctx: RuleContext): Problem[] {
  const out: Problem[] = [];
  for (const { file, drill } of ctx.drills) {
    const lex = lexicon(ctx, drill);
    const sound = drillSound(drill);
    const main = sound.targets[0].us;
    for (const ex of drill.exercises) {
      if (ex.type !== "minimal_pair") continue;
      const named = new Set(namedIpaSymbols(`${ex.instruction.th} ${ex.instruction.en ?? ""}`).map((s) => ipaTokens(s).join("")));
      if (named.size === 0) continue;
      // A sequence file: naming one of the file's sequences (the main one or another cluster of the family) covers its own
      // sounds and the inserted /ə/. A single-sound file: an instruction that names ONLY the file's sound ("has /θ/ or not")
      // fits every pair of the file; once it names another sound, every pair's other sound must be named.
      const onlyOwn = !sound.sequence && [...named].every((s) => s === main);
      /** `seq`: the sequence of the file the pair is a pair of (the main one or another cluster of the family). */
      const covers = (s: string, seq: string[]) =>
        named.has(s) ||
        (onlyOwn && named.has(main)) ||
        (sound.sequence && named.has(seq.join("")) && (seq.includes(s) || s === "ə" || s === seq.join("")));
      ex.pairs.forEach((p, n) => {
        const a = lex.ipa(p.a);
        const b = lex.ipa(p.b);
        if (!a || !b || pairProblems(sound, a, b, [p.a, p.b]).length) return; // not a pair of this file: reported by phoneme-drill
        const hit = sound.targets.map((t) => ({ seq: ipaTokens(t.us), involved: contrastedSounds(sound, t.us, a[0].us, b[0].us) })).find((x) => x.involved !== null);
        const involved = hit?.involved;
        if (!hit || !involved) return;
        const missing = involved.filter((s) => !covers(s, hit.seq));
        if (missing.length) {
          out.push({
            rule: PHONEME_DRILL_INSTRUCTION_RULE, file, id: ex.id, ...(PHONEME_DRILL_INSTRUCTION_SEVERITY === "warning" ? { severity: "warning" as const } : {}),
            message: `the instruction names ${[...named].map((s) => `/${s}/`).join(" ")} but pairs[${n}] "${p.a}" - "${p.b}" contrasts ${involved.map((s) => `/${s}/`).join(" ")} (in the US IPA): ${missing.map((s) => `/${s}/`).join(" ")} is not named. Name every sound the item's pairs contrast, or use an instruction that names no sound ("ฟังแล้วเลือกคำที่ได้ยิน").`,
          });
        }
      });
    }
  }
  return out;
}

export type HardFinal = "B" | "C";
const VOICELESS_FINAL = new Set(["t", "k"]);
const BEFORE_B = new Set(["n", "ŋ", "s"]);
const L_AFTER = (prev: string) => (prev.length > 1 && prev.endsWith("r")) || prev === "oʊ" || prev === "əʊ";

/** The class of a drop or swap in one accent's IPA, or null. */
function classOf(x: string, y: string): HardFinal | null {
  if (severalWords(x) || severalWords(y)) return null;
  const A = sounds(x);
  const B = sounds(y);
  const [L, S] = A.length >= B.length ? [A, B] : [B, A];
  if (L.length === S.length) {
    const last = L.length - 1;
    const same = L.slice(0, last).every((t, i) => t === S[i]);
    return same && new Set([L[last], S[last]]).size === 2 && ["t", "d"].includes(L[last]) && ["t", "d"].includes(S[last]) ? "C" : null;
  }
  if (L.length !== S.length + 1) return null;
  for (let k = L.length - 1; k >= 1; k--) {
    if (![...L.slice(0, k), ...L.slice(k + 1)].every((t, i) => t === S[i])) continue;
    const dropped = L[k];
    const prev = L[k - 1];
    if (k === L.length - 1 && dropped === "d" && prev === "l") return "C";
    if (dropped === "l" && L_AFTER(prev)) return "C";
    if (k === L.length - 1 && VOICELESS_FINAL.has(dropped) && BEFORE_B.has(prev)) return "B";
    return null;
  }
  return null;
}

/**
 * Whether a word pair hangs on a weak final consonant, judged on the first entry of each word in the US and the UK IPA (the harder
 * class of the two accents):
 * - C: the LAST sound of the longer word is /d/ after /l/ dropped (hole - hold, call - called); a final /t/-/d/ swap (send - sent,
 *   build - built); /l/ dropped after an r-coloured vowel or /oʊ/ (word - world, code - cold);
 * - B: the LAST sound of the longer word, a voiceless /t/ or /k/ after /n/, /ŋ/ or /s/, dropped (when - went, thing - think,
 *   guess - guest).
 * Misses: the sentence around the word (except the linking rule of the listen items), stress, weak sounds inside a word, other
 * entries of a homograph, and any weak final the groups do not name (a final /z/, a /p/ after /m/).
 */
export function hardFinalClass(a: Ipa[], b: Ipa[]): HardFinal | null {
  if (!a.length || !b.length) return null;
  const c = [classOf(a[0].us, b[0].us), classOf(a[0].uk, b[0].uk)];
  return c.includes("C") ? "C" : c.includes("B") ? "B" : null;
}

/** The hard classes of an item's pairs: its minimal pairs, or a listen item's answer against each other one-word choice. */
function itemClasses(ex: PhonemeDrillExercise, lex: Lexicon): HardFinal[] {
  const cls = (x: string, y: string) => {
    const a = lex.ipa(x);
    const b = lex.ipa(y);
    return a && b ? hardFinalClass(a, b) : null;
  };
  if (ex.type === "minimal_pair") return ex.pairs.map((p) => cls(p.a, p.b)).filter((c): c is HardFinal => c !== null);
  if (ex.type !== "listen_choose") return [];
  const answer = ex.choices[ex.answer];
  if (answer === undefined) return [];
  const words = tokens(ex.audioText);
  const at = words.indexOf(tokens(answer)[0] ?? "");
  const next = at >= 0 ? words[at + 1] : undefined;
  return ex.choices.flatMap((c, i) => {
    if (i === ex.answer) return [];
    const k = cls(answer, c);
    if (k === null) return [];
    // "They called us.": a final /d/ after /l/ linked to a vowel is heard (the reviewer's group C is -ed after l before a consonant)
    const linked = next !== undefined && /^[aeiou]/.test(next) && isFinalLd(lex, answer, c);
    return linked ? [] : [k];
  });
}
function isFinalLd(lex: Lexicon, x: string, y: string): boolean {
  const a = lex.ipa(x)?.[0];
  const b = lex.ipa(y)?.[0];
  if (!a || !b) return false;
  const [L, S] = sounds(a.us).length > sounds(b.us).length ? [sounds(a.us), sounds(b.us)] : [sounds(b.us), sounds(a.us)];
  return L.length === S.length + 1 && L[L.length - 1] === "d" && L[L.length - 2] === "l";
}

export function checkPhonemeDrillHardFinals(ctx: RuleContext): Problem[] {
  const out: Problem[] = [];
  for (const { file, drill } of ctx.drills) {
    if (!drillSound(drill).sequence) continue;
    const lex = lexicon(ctx, drill);
    const problem = (id: string | undefined, message: string): Problem => ({ rule: PHONEME_DRILL_HARD_FINALS_RULE, file, id, message });
    let withB = 0;
    let withC = 0;
    for (const ex of drill.exercises) {
      const classes = itemClasses(ex, lex);
      if (classes.length > 1) out.push(problem(ex.id, `holds ${classes.length} pairs that hang on a weak final consonant (${classes.join(", ")}): an item may hold one, with a clear pair beside it (two pairs each heard right 70% of the time are right together only 49% of the time).`));
      if (classes.includes("B")) withB += 1;
      if (classes.includes("C")) withC += 1;
    }
    const maxC = PHONEME_DRILL_HARD_C_MAX_BY_CODE[drill.phoneme] ?? PHONEME_DRILL_HARD_C_MAX;
    if (withB > PHONEME_DRILL_HARD_B_MAX) out.push(problem(undefined, `${withB} graded items hold a B pair (a final voiceless t or k dropped after n, ŋ or s: when - went, thing - think); at most ${PHONEME_DRILL_HARD_B_MAX}, because a phone's voice says these finals weakly and a retest of 8 needs 7 right.`));
    if (withC > maxC) out.push(problem(undefined, `${withC} graded items hold a C pair (a final d after l dropped, a final t/d swap, an l after an r-vowel or /oʊ/ dropped: hole - hold, send - sent, word - world); at most ${maxC}.`));
  }
  return out;
}
