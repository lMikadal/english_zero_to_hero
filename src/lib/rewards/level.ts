// The learner's level (เลเวล) from lifetime points earned (docs/PROGRESS.md). Spending never lowers it, and it is not the
// CEFR estimate (ระดับ). Client-safe: pure functions.

const assertWhole = (value: number, min: number, what: string) => {
  if (!Number.isInteger(value) || value < min) throw new Error(`${what} must be an integer >= ${min}, got ${value}`);
};

/** Lifetime points needed to reach level `n`: T(n) = 2(n-1)(2n+1), so level 1 = 0, level 2 = 10, level 3 = 28 ... */
export function pointsForLevel(n: number): number {
  assertWhole(n, 1, "level");
  return 2 * (n - 1) * (2 * n + 1);
}

/** The level a lifetime total reaches. No cap. A loop (not the square-root formula) so it can never be off by rounding. */
export function levelFromPoints(points: number): number {
  assertWhole(points, 0, "points");
  let level = 1;
  while (pointsForLevel(level + 1) <= points) level++;
  return level;
}

export type LevelProgress = {
  level: number;
  /** lifetime points at which `level` was reached */
  levelStart: number;
  /** lifetime points at which the next level is reached */
  nextLevelAt: number;
  /** points earned since `levelStart` */
  intoLevel: number;
  /** points still needed for the next level */
  toNext: number;
};

/** The level and the bar to the next one. */
export function levelProgress(points: number): LevelProgress {
  const level = levelFromPoints(points);
  const levelStart = pointsForLevel(level);
  const nextLevelAt = pointsForLevel(level + 1);
  return { level, levelStart, nextLevelAt, intoLevel: points - levelStart, toNext: nextLevelAt - points };
}
