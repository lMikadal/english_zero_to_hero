/** A tap this soon after the previous answer is the tail of the same gesture (a double tap), not a new decision. */
export const TAP_GUARD_MS = 400;

/** The clock the guard reads: an object so a test can replace `now` (tests tap faster than any learner). */
export const tapClock = { now: (): number => performance.now() };
