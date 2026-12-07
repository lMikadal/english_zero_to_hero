// Pure helpers of the checkpoint screens (client-safe): counts, the resume number, and what the result screen shows.
import type { CompleteCheckpointResponse, ReplaySkill } from "@/lib/attempts/contract";
import { CHECKPOINT_INTERVAL } from "@/lib/content/checkpoint-schema";
import type { CompleteResult } from "@/lib/offline/sink";

/** What these helpers read of a checkpoint: the full one or the concealed one the page sends (src/lib/checkpoints/conceal.ts). */
type Exercises = { sections: readonly { exercises: readonly { id: string }[] }[] };

/** Every exercise id of the checkpoint in play order. */
export const exerciseIds = (cp: Exercises): string[] => cp.sections.flatMap((s) => s.exercises.map((e) => e.id));
export const totalExercises = (cp: Exercises): number => exerciseIds(cp).length;

/** 1-based number of the first exercise not in `answered` (stored answers + the ones skipped on this device), counted in the whole set (the label "ทำต่อ (ข้อ x / n)"). */
export function resumeNumber(cp: Exercises, answered: readonly string[]): number {
  const done = new Set(answered);
  const ids = exerciseIds(cp);
  const i = ids.findIndex((id) => !done.has(id));
  return i < 0 ? ids.length + 1 : i + 1;
}

/** Checkpoint after day 30 is number 1, after day 60 number 2 ... (the "ครั้งที่ k" of every title). */
export const checkpointNumber = (afterDay: number): number => afterDay / CHECKPOINT_INTERVAL;

/** What the result screen draws. `streak` is null when it is not known. */
export type ResultDisplay = {
  result: CompleteCheckpointResponse["result"];
  streak: { current: number; longest: number } | null;
  nextDay: number | null;
};
export const displayFromResponse = (r: CompleteCheckpointResponse): ResultDisplay => ({ result: r.result, streak: r.streak, nextDay: r.nextDay });

/** The state of the result screen. */
export type Completion =
  | { kind: "pending" }
  | { kind: "shown"; display: ResultDisplay }
  | { kind: "queued" }
  /** `error` is the server's reason (the 4xx body's `error`), when it sent one. */
  | { kind: "rejected"; code: 400 | 409; error?: string }
  /** completeCheckpoint threw: nothing was decided, asking again is safe. */
  | { kind: "error" };

export function completionOf(r: CompleteResult<CompleteCheckpointResponse> | { status: "error" } | null): Completion {
  if (r === null) return { kind: "pending" };
  switch (r.status) {
    case "done": return { kind: "shown", display: displayFromResponse(r.response) };
    case "queued": return { kind: "queued" };
    case "rejected": return r.error === undefined ? { kind: "rejected", code: r.code } : { kind: "rejected", code: r.code, error: r.error };
    case "error": return { kind: "error" };
  }
}

/** The key of a replay link in the set of links already practised after the sitting: "<day>:<skill>". */
export const practisedKey = (day: number, skill: ReplaySkill): string => `${day}:${skill}`;

/**
 * A 0..1 score as the whole percent the learner reads: rounded DOWN (with a hair of tolerance for floating point, so 0.29 is
 * 29), so a failing 0.699 never shows as the pass mark 70%. Pass or fail itself always comes from `isCheckpointPass`.
 */
export const percentShown = (score: number): number => Math.floor(score * 100 + 1e-9);

/**
 * What the result screen says when the server refused to complete the sitting, and what it offers.
 * - 409 `retake_tomorrow` (D4: a second sitting saved on the same local day): the retake line, and no fresh start, since a new
 *   sitting would be refused the same way until tomorrow; the screen offers only "กลับหน้าแรก".
 * - everything else (`not_completable`, `invalid_body`, no reason, a reason this client does not know): no answers of this
 *   sitting on the server, so a NEW sitting (new session id) is the way out.
 */
export function rejectedMessage(code: 400 | 409, reason?: string): { text: string; restart: boolean } {
  if (code === 409 && reason === "retake_tomorrow") return { text: "สอบอีกครั้งได้ตั้งแต่พรุ่งนี้", restart: false };
  return { text: "บันทึกผลไม่ได้ ไม่มีคำตอบของรอบนี้บนเซิร์ฟเวอร์ ลองทำใหม่", restart: true };
}
