// Which word picture the learner works on (docs/PROGRESS.md section 8). Client-safe: a pure function of the collection's
// numbers and days, the pictures solved and the lessons done; shared by getRewards, the handlers and the future page.

/** What the rules need of a picture: its number and the lesson day that teaches its word. */
export type PictureMeta = { readonly n: number; readonly fromDay: number };

/**
 * `open`: picture `n` can be bought and guessed. Otherwise none: `all_solved` (every picture there is now is solved) or
 * `finish_day` (the next unsolved picture waits for the lesson of `day`).
 */
export type PictureStatus = { status: "open"; n: number } | { status: "all_solved" } | { status: "finish_day"; day: number };

/**
 * The lowest `n` not solved whose `fromDay` lesson is done. No weekly limit: a right guess makes the next one current at
 * once. When none is open, the day to finish is the smallest `fromDay` among the unsolved pictures (with the validator's
 * order rule that is the next picture's day).
 */
export function currentPicture(collection: readonly PictureMeta[], solved: ReadonlySet<number>, doneDays: ReadonlySet<number>): PictureStatus {
  const unsolved = collection.filter((p) => !solved.has(p.n)).sort((a, b) => a.n - b.n);
  const open = unsolved.find((p) => doneDays.has(p.fromDay));
  if (open) return { status: "open", n: open.n };
  if (unsolved.length === 0) return { status: "all_solved" };
  return { status: "finish_day", day: Math.min(...unsolved.map((p) => p.fromDay)) };
}
