/** Kept free under the last control: the player's sticky action bar (its bottom padding) lies over the last pixels of the screen. */
export const BAR_ROOM = 40;

/**
 * Scrolls just enough to bring the bottom of `target` above the action bar (and the on-screen keyboard: `visualViewport` is
 * what is really visible); nothing when it already is. Measured, not `scrollIntoView`: the action bar is sticky, so the
 * browser thinks an element under it is in view.
 */
export function keepInView(target: HTMLElement | null) {
  if (!target) return;
  const vv = window.visualViewport;
  const visibleBottom = (vv ? vv.offsetTop + vv.height : window.innerHeight) - BAR_ROOM;
  const hidden = target.getBoundingClientRect().bottom - visibleBottom;
  if (hidden > 0) window.scrollBy({ top: hidden, behavior: "instant" });
}
