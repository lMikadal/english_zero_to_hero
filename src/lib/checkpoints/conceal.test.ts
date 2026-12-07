// Guard over the REAL checkpoint files (docs/FINDINGS.md "เฉลยอยู่ในข้อมูล"): what the checkpoint page sends to the browser,
// serialised as it crosses the wire, holds no answer key. Per type: the exact keys that may be sent (a new field is caught
// too), the removed fields are absent, and removed sentences appear nowhere in the payload, except the allow-list below.
import { describe, expect, it } from "vitest";
import { tileLabel } from "@/components/exercises/ui/tile-label";
import { comparableAnswer } from "@/lib/answers/normalize";
import { checkpointFixture } from "@/lib/answers/test-content";
import type { Checkpoint } from "@/lib/content/checkpoint-schema";
import { getCheckpoint, getVocabLookup } from "@/lib/content/repo";
import { exerciseSchema, type Exercise, type ExerciseType } from "@/lib/content/schema";
import { checkpointVocabIds, concealCheckpoint, concealExercise, type ConcealedCheckpoint } from "./conceal";

const DAYS = Array.from({ length: 12 }, (_, i) => (i + 1) * 30);
const real = DAYS.map((d) => getCheckpoint(d)).filter((c): c is Checkpoint => c !== null);

const BASE = ["id", "type", "instruction", "phonemes"];
/** Every key an exercise of the type may carry to the browser; "banned" = never in a checkpoint. A Record: a new type must be listed. */
const ALLOWED: Record<ExerciseType, readonly string[] | "banned"> = {
  listen_choose: [...BASE, "audioText", "question", "choices"],
  read_passage: [...BASE, "text", "glossary", "questions"],
  dictation: [...BASE, "audioText"],
  fill_blank: [...BASE, "text"],
  translate_th_en: [...BASE, "th"],
  arrange_words: [...BASE, "tiles"],
  speak_answer: [...BASE, "prompt", "checklist"],
  // ALLOW-LIST (unavoidable): the browser speaks pair[pair.answer] itself, and that is one of the two words on screen, so
  // `answer` is sent; dropping it for the spoken word would tell exactly the same.
  minimal_pair: [...BASE, "pairs"],
  // ALLOW-LIST (not hidden): both columns are keyed by the vocab id the answer sends (AttemptAnswer "match"); hiding the
  // pairing needs a new id mapping, i.e. a contract change.
  vocab_match: [...BASE, "pairs"],
  repeat_after_me: [...BASE, "text", "ipa"],
  shadowing: [...BASE, "lines"],
  phoneme_intro: "banned", grammar_note: "banned", free_write: "banned", roleplay: "banned", spell_word: "banned", use_in_sentence: "banned",
};

/** The answer sentences of an exercise that must appear nowhere in what is sent. */
function removedSentences(e: Exercise): string[] {
  switch (e.type) {
    // ALLOW-LIST (unavoidable): `audioText` is spoken by the browser and IS the dictation answer; an `accept` entry equal to it is not a leak.
    case "dictation": return (e.accept ?? []).filter((a) => comparableAnswer(a) !== comparableAnswer(e.audioText));
    case "translate_th_en": return e.accept;
    case "arrange_words": return [e.answer, ...(e.accept ?? [])];
    case "speak_answer": return [e.sampleAnswer];
    default: return [];
  }
}

const pages = real.map((cp) => ({ cp, sent: JSON.parse(JSON.stringify(concealCheckpoint(cp, getVocabLookup(checkpointVocabIds(cp))))) as Record<string, unknown> & { checkpoint: Checkpoint; vocab: Record<string, object> } }));
const cases = pages.flatMap(({ cp, sent }) =>
  cp.sections.flatMap((s, si) => s.exercises.map((e, ei) => ({ id: e.id, e, c: sent.checkpoint.sections[si].exercises[ei] as unknown as Record<string, unknown> }))),
);

describe("what the checkpoint page sends holds no answer key (real content)", () => {
  it("reads every checkpoint file", () => {
    expect(real.map((c) => c.afterDay)).toEqual(DAYS);
  });

  it.each(cases)("$id: only the allowed keys, the removed ones are absent", ({ e, c }) => {
    const allowed = ALLOWED[e.type];
    expect(allowed).not.toBe("banned");
    expect(Object.keys(c).filter((k) => !(allowed as readonly string[]).includes(k))).toEqual([]);
    // what is kept is kept unchanged
    for (const k of Object.keys(c)) if (k !== "tiles" && k !== "questions") expect(c[k], k).toEqual((e as Record<string, unknown>)[k]);
  });

  it.each(cases)("$id: no removed answer sentence anywhere in the exercise sent", ({ e, c }) => {
    const text = JSON.stringify(c);
    for (const s of removedSentences(e)) expect(text, s).not.toContain(s);
  });

  it.each(cases.filter(({ e }) => e.type === "read_passage"))("$id: every question keeps its text and choices, not its answer", ({ e, c }) => {
    if (e.type !== "read_passage") throw new Error("filtered");
    expect(c.questions).toEqual(e.questions.map((q) => ({ question: q.question, choices: q.choices })));
  });

  it.each(cases.filter(({ e }) => e.type === "arrange_words"))("$id: the tiles are the same words, shuffled into no correct sentence, labelled as before", ({ e, c }) => {
    if (e.type !== "arrange_words") throw new Error("filtered");
    const tiles = c.tiles as { word: string; label: string }[];
    expect(tiles.map((t) => t.word).sort()).toEqual([...e.words].sort());
    const sentences = [e.answer, ...(e.accept ?? [])];
    expect(sentences.map((x) => comparableAnswer(x))).not.toContain(comparableAnswer(tiles.map((t) => t.word).join(" ")));
    for (const t of tiles) expect(t.label).toBe(tileLabel(t.word, sentences));
  });

  it("the vocabulary sent has the word, the Thai meaning and the IPA only (no spellings, forms or examples)", () => {
    for (const { sent } of pages) {
      expect(Object.keys(sent).sort()).toEqual(["checkpoint", "vocab"]);
      for (const v of Object.values(sent.vocab)) expect(Object.keys(v).sort()).toEqual(["ipa", "th", "word"]);
    }
  });
});

/** Per type, the schema fields the concealment removes. With ALLOWED it must cover every field of the schema. */
const REMOVED: Partial<Record<ExerciseType, readonly string[]>> = {
  listen_choose: ["answer"],
  dictation: ["accept", "strict"],
  fill_blank: ["answer", "strict"],
  translate_th_en: ["accept", "strict"],
  arrange_words: ["words", "answer", "accept", "statementOnly"],
  speak_answer: ["sampleAnswer", "keywords"],
};

// The guard above sees only fields the real files use. This one reads the SCHEMA: a field added to an exercise type later
// passes through concealExercise's `...rest`, so it must be decided here (ALLOWED = sent, REMOVED = kept on the server) or fail.
describe("every schema field of a checkpoint exercise type is decided: sent or removed", () => {
  const shapes = exerciseSchema.options.map((o) => ({ type: o.shape.type.value as ExerciseType, shape: o.shape as Record<string, unknown> }));
  it.each(shapes.filter(({ type }) => ALLOWED[type] !== "banned"))("$type", ({ type, shape }) => {
    const decided = new Set([...(ALLOWED[type] as readonly string[]), ...(REMOVED[type] ?? [])]);
    expect(Object.keys(shape).filter((k) => !decided.has(k))).toEqual([]);
    // nothing is both sent and removed
    expect((REMOVED[type] ?? []).filter((k) => (ALLOWED[type] as readonly string[]).includes(k))).toEqual([]);
  });
  it("read_passage: a question has exactly question, choices and the removed answer", () => {
    const read = exerciseSchema.options.find((o) => o.shape.type.value === "read_passage") as unknown as { shape: { questions: { element: { shape: object } } } };
    expect(Object.keys(read.shape.questions.element.shape).sort()).toEqual(["answer", "choices", "question"]);
  });
});

describe("the types keep the full content away from the checkpoint screens", () => {
  it("a full checkpoint is not a ConcealedCheckpoint, and a concealed one is not a Checkpoint (checked by tsc)", () => {
    // @ts-expect-error the full content carries the answer key (`answer` is declared absent in the concealed type)
    const toScreens: ConcealedCheckpoint = checkpointFixture;
    // @ts-expect-error the server's grading cannot be handed the concealed content
    const toGrading: Checkpoint = concealCheckpoint(checkpointFixture, {}).checkpoint;
    expect([toScreens, toGrading]).toHaveLength(2);
  });
});

describe("concealExercise", () => {
  it("throws for a type that cannot be in a checkpoint instead of sending its key", () => {
    const spell: Exercise = { id: "c030-write-09", type: "spell_word", instruction: { th: "สะกดคำ" }, vocabId: "v-dog" };
    expect(() => concealExercise(spell)).toThrow(/spell_word cannot be in a checkpoint/);
  });

  it("keeps the rest of the checkpoint (title, sections, weights, review days) as it is", () => {
    const { checkpoint } = concealCheckpoint(checkpointFixture, {});
    const shell = (cp: { sections: { exercises: unknown }[] }) => ({ ...cp, sections: cp.sections.map((s) => ({ ...s, exercises: null })) });
    expect(shell(checkpoint)).toEqual(shell(checkpointFixture));
    expect(checkpoint.sections.flatMap((s) => s.exercises.map((e) => e.id))).toEqual(checkpointFixture.sections.flatMap((s) => s.exercises.map((e) => e.id)));
  });
});
