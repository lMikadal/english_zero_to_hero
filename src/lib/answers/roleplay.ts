// The limits of a scripted roleplay, in one place: the lesson schema, the attempts contract, the grader (device and server),
// the player and the content rules all read these, so they cannot drift apart. Client-safe: no imports but a type.
import type { Exercise } from "@/lib/content/schema";

export const ROLEPLAY_MIN_TURNS = 3;
export const ROLEPLAY_MAX_TURNS = 5;
export const ROLEPLAY_MAX_GOALS = 6;
/** A typed reply is one or two sentences. Counted like MAX_SENTENCE_CHARS: UTF-16 units on the device and in the grader, code points in the contract (the looser). */
export const MAX_ROLEPLAY_REPLY_CHARS = 200;

/**
 * Can this exercise be played in this version, as far as its content goes? A roleplay only with scripted `turns`: without
 * them it is the future AI conversation, and the player shows "ยังไม่รองรับ" rather than something that half-works.
 */
export function isPlayable(ex: Exercise): boolean {
  return ex.type !== "roleplay" || ex.turns !== undefined;
}
