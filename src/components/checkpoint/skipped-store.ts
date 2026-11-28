// Exercises the learner skipped in a checkpoint sitting ("ข้าม": no English voice on the device), remembered on THIS device.
// A skipped exercise stores nothing on the server (it scores 0, plan D12), so the server's resume list cannot know it; without
// this the sitting resumed before every skipped exercise and the learner had to press "ข้าม" on each of them again.
//
// One localStorage key per sitting: `checkpoint-skipped:<afterDay>:<sessionId>` = JSON list of exercise ids. Every access is
// guarded: when storage is missing, refuses, or holds something else, the answer is "nothing skipped" and the exercises are
// simply asked again. Nothing here is sent anywhere and nothing here changes the score.
const PREFIX = "checkpoint-skipped:";
const keyOf = (afterDay: number, sessionId: string) => `${PREFIX}${afterDay}:${sessionId}`;

/** The stored value as text (a stable snapshot for useSyncExternalStore), or null. */
export function readSkippedRaw(afterDay: number, sessionId: string): string | null {
  try {
    return window.localStorage.getItem(keyOf(afterDay, sessionId));
  } catch {
    return null;
  }
}

/** The ids of a stored value that are exercises of the checkpoint (`validIds`), in stored order; anything malformed is []. */
export function parseSkipped(raw: string | null, validIds: readonly string[]): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    const valid = new Set(validIds);
    return [...new Set(value.filter((id): id is string => typeof id === "string" && valid.has(id)))];
  } catch {
    return [];
  }
}

/** Adds one skipped exercise to the sitting's list. Never throws. */
export function rememberSkipped(afterDay: number, sessionId: string, exerciseId: string, validIds: readonly string[]): void {
  try {
    const ids = parseSkipped(readSkippedRaw(afterDay, sessionId), validIds);
    if (!ids.includes(exerciseId)) window.localStorage.setItem(keyOf(afterDay, sessionId), JSON.stringify([...ids, exerciseId]));
  } catch {
    // storage is full or switched off: the exercise is asked again after a reload, as before
  }
}

/** The sitting is finished on the server: its list is of no use any more. Never throws. */
export function forgetSkipped(afterDay: number, sessionId: string): void {
  try {
    window.localStorage.removeItem(keyOf(afterDay, sessionId));
  } catch {
    // nothing to do
  }
}

/** A sitting of this checkpoint starts or goes on: drop the lists of its OTHER sittings (they can never be resumed). Never throws. */
export function pruneSkipped(afterDay: number, keepSessionId: string): void {
  try {
    const storage = window.localStorage;
    const mine = `${PREFIX}${afterDay}:`;
    const stale: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key !== null && key.startsWith(mine) && key !== keyOf(afterDay, keepSessionId)) stale.push(key);
    }
    for (const key of stale) storage.removeItem(key);
  } catch {
    // nothing to do
  }
}
