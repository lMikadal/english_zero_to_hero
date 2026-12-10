/** Kept free under the last control at the least: the player's sticky action bar (its bottom padding) lies over the last pixels of the screen. */
export const BAR_ROOM = 40;
/** The player's sticky bar marks itself with this attribute (PlayerFrame, ReviewSession). */
const ACTION_BAR = "[data-action-bar]";

/**
 * Scrolls just enough to bring the bottom of `target` above the action bar (and the on-screen keyboard: `visualViewport` is
 * what is really visible); nothing when it already is. Measured, not `scrollIntoView`: the action bar is sticky, so the
 * browser thinks an element under it is in view. The bar is measured too: before an answer it holds ตรวจคำตอบ and is taller
 * than BAR_ROOM. A bar below the visible area (behind the iOS keyboard) covers nothing, so BAR_ROOM is kept then.
 */
export function keepInView(target: HTMLElement | null) {
  if (!target) return;
  const vv = window.visualViewport;
  const visible = vv ? vv.offsetTop + vv.height : window.innerHeight;
  const bar = document.querySelector<HTMLElement>(ACTION_BAR);
  const barRoom = bar ? visible - bar.getBoundingClientRect().top : 0;
  const hidden = target.getBoundingClientRect().bottom - (visible - Math.max(BAR_ROOM, barRoom));
  if (hidden > 0) window.scrollBy({ top: hidden, behavior: "instant" });
}
