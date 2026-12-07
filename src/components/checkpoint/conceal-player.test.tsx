// Player-level version of conceal-guard.test.tsx (plan D5): the whole checkpoint player plays the fixture twice with the SAME
// learner inputs, once with the answer key set so they are right and once so they are wrong. Every screen before the result
// (frame, live region, focus, buttons, progress bar) must be identical, and nothing may be graded on the device.
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderConcealed, renderExercise, type ExerciseHandlers } from "@/components/exercises/registry";
import { fakeAudio, renderWithAudio } from "@/components/exercises/test-helpers";
import { CheckLabelContext } from "@/components/exercises/ui/CheckButton";
import { LessonPlayer } from "@/components/player/LessonPlayer";
import type { Grade } from "@/lib/answers/grade";
import { checkpointFixture, readLesson } from "@/lib/answers/test-content";
import { checkpointVocabIds, concealCheckpoint } from "@/lib/checkpoints/conceal";
import type { Checkpoint } from "@/lib/content/checkpoint-schema";
import { getCheckpoint, getVocabLookup } from "@/lib/content/repo";
import type { Exercise } from "@/lib/content/schema";
import { CheckpointPlayer } from "./CheckpointPlayer";
import { confirm, fakeCheckpointSink, fillIn, fixtureVocab, nextButton, SESSION } from "./test-support";

vi.spyOn(window, "scrollTo").mockImplementation(() => {});

/** The fixture with every answer key made right for "zzz" / the first option, or wrong for it. Keys only: nothing the learner sees. */
function keyed(cp: Checkpoint, right: boolean): Checkpoint {
  const flip = <T,>(a: T, b: T) => (right ? a : b);
  const fix = (e: Exercise): Exercise => {
    switch (e.type) {
      case "listen_choose": return { ...e, answer: flip(0, 1) };
      case "minimal_pair": return { ...e, pairs: e.pairs.map((p) => ({ ...p, answer: flip("a", "b") })) };
      case "read_passage": return { ...e, questions: e.questions.map((q) => ({ ...q, answer: flip(0, 1) })) };
      case "dictation": return { ...e, audioText: flip("zzz", e.audioText), accept: flip(["zzz"], e.accept) };
      case "translate_th_en": return { ...e, accept: flip(["zzz"], ["qqq"]) };
      case "fill_blank": return { ...e, answer: e.answer.map(() => flip("zzz", "qqq")) };
      default: return e; // arrange_words (the key shapes the pool) and vocab_match (no key in the content) are covered by conceal-guard
    }
  };
  return { ...cp, sections: cp.sections.map((s) => ({ ...s, exercises: s.exercises.map(fix) })) };
}

const describeFocus = () => {
  const a = document.activeElement as HTMLElement | null;
  return a ? `${a.tagName}|${a.getAttribute("aria-label") ?? ""}|${(a.textContent ?? "").trim().slice(0, 20)}` : "none";
};

async function walk(cp: Checkpoint) {
  const fake = fakeCheckpointSink();
  const page = concealCheckpoint(cp, fixtureVocab); // what the page sends
  const view = renderWithAudio(
    <CheckpointPlayer checkpoint={page.checkpoint} vocab={page.vocab} sink={fake.sink} sessionId={SESSION} practised={new Set()} onRestart={() => {}} />,
    fakeAudio(true),
  );
  const user = userEvent.setup();
  const frames: string[] = [];
  const snap = (label: string) => frames.push(`${label}\n${describeFocus()}\n${view.container.innerHTML}`);
  for (const e of cp.sections.flatMap((s) => s.exercises)) {
    snap(`${e.id} shown`);
    await fillIn(e, user);
    snap(`${e.id} filled`);
    await confirm(e, user);
    snap(`${e.id} answered`);
    await user.click(nextButton());
  }
  await screen.findByRole("heading", { level: 1, name: /ผลแบบทดสอบ/ });
  view.unmount();
  return frames;
}

describe("the checkpoint player shows nothing that depends on right or wrong", () => {
  it("plays the whole fixture with a right and with a wrong answer key: every screen, live region and focus is identical", async () => {
    const right = await walk(keyed(checkpointFixture, true));
    const wrong = await walk(keyed(checkpointFixture, false));
    expect(right.length).toBe(16 * 3);
    right.forEach((frame, i) => expect(wrong[i], `frame ${i}`).toBe(frame));
  }, 60_000);

  it("self-test: the lesson player, which does reveal, does differ between the same two runs (so this comparison can fail)", async () => {
    const run = async (right: boolean) => {
      const e = keyed(checkpointFixture, right).sections[1].exercises[0]; // listen_choose
      const lesson = { ...readLesson(1), sections: [{ skill: "listening" as const, title: { en: "L", th: "ฟัง" }, exercises: [e] }] };
      const fake = fakeCheckpointSink();
      const view = renderWithAudio(<LessonPlayer lesson={lesson} vocab={{}} sink={fake.sink} />, fakeAudio(true));
      const user = userEvent.setup();
      await user.click(screen.getAllByRole("radio")[0]);
      await user.click(screen.getByRole("button", { name: "ตรวจคำตอบ" }));
      const html = view.container.innerHTML;
      view.unmount();
      return html;
    };
    expect(await run(true)).not.toBe(await run(false));
  });
});

// The page sends the concealed checkpoint (src/lib/checkpoints/conceal.ts). For every exercise of the REAL checkpoint files the
// concealed version must look the same and send the same answer as the full one played with reveal=false: on show, after
// the learner's input, and locked once the SAVED result is given (the confirm button is gone). Nothing may throw.
describe("the concealed checkpoint plays exactly like the full one (real content)", () => {
  const SAVED: Grade = { correct: true, score: 1 };
  const real = Array.from({ length: 12 }, (_, i) => getCheckpoint((i + 1) * 30)).filter((c): c is Checkpoint => c !== null);
  const cases = real.flatMap((cp) => {
    const vocab = getVocabLookup(checkpointVocabIds(cp));
    const page = concealCheckpoint(cp, vocab);
    return cp.sections.flatMap((s, si) => s.exercises.map((e, ei) => ({ id: e.id, e, c: page.checkpoint.sections[si].exercises[ei], vocab, cvocab: page.vocab })));
  });
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

  async function play(e: Exercise, draw: (h: Omit<ExerciseHandlers, "reveal">) => ReactNode) {
    const onAnswer = vi.fn();
    const ui = (result?: Grade) => (
      <CheckLabelContext.Provider value="ยืนยันคำตอบ"><main>{draw({ vocab: {}, onAnswer, onContinue: () => {}, result })}</main></CheckLabelContext.Provider>
    );
    const view = renderWithAudio(ui(), fakeAudio(true));
    const user = userEvent.setup();
    await settle();
    const frames = [view.container.innerHTML];
    await fillIn(e, user);
    await confirm(e, user);
    frames.push(view.container.innerHTML);
    view.rerender(ui(SAVED));
    await settle();
    frames.push(view.container.innerHTML);
    const locked = screen.queryByRole("button", { name: "ยืนยันคำตอบ" }) === null;
    view.unmount();
    return { frames, answers: onAnswer.mock.calls, locked };
  }

  it("reads every checkpoint file", () => expect(real).toHaveLength(12));

  it.each(cases)("$id", async ({ e, c, vocab, cvocab }) => {
    const full = await play(e, (h) => renderExercise(e, { ...h, vocab, reveal: false }));
    const concealed = await play(e, (h) => renderConcealed(c, { ...h, vocab: cvocab }));
    expect(concealed.answers).toHaveLength(1);
    expect(concealed.answers).toEqual(full.answers);
    concealed.frames.forEach((f, i) => expect(f, `frame ${i}`).toBe(full.frames[i]));
    expect(concealed.locked).toBe(true);
  });
});
