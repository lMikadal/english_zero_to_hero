// Shared by touch-targets.test.tsx and component tests: finds interactive elements without a 44px minimum-height
// class, or without a class that keeps them at least 44px wide.
const INTERACTIVE = "button, a, input, select, textarea, [role=radio]";
/** Elements sized another way (none today). Add a selector here only with a reason. */
const ALLOW: string[] = [];
/** h-11 (44px) or taller, min- or fixed. */
const TALL_ENOUGH = /(^|\s)(min-)?h-(1[1-9]|[2-9]\d)(\s|$)/;
/**
 * w-11 (44px) or wider, min- or fixed, full width, growing to fill a row, or a block-level box (flex, grid, block),
 * which takes the whole width of its container. An inline box (inline-flex, a bare <button>) needs one of the others.
 */
const WIDE_ENOUGH = /(^|\s)((min-)?w-(1[1-9]|[2-9]\d|full)|flex-1|grow|flex|grid|block)(\s|$)/;

export function smallTargets(root: ParentNode): string[] {
  return Array.from(root.querySelectorAll(INTERACTIVE))
    .filter((el) => !ALLOW.some((s) => el.matches(s)))
    .filter((el) => {
      const cls = el.getAttribute("class") ?? "";
      return !TALL_ENOUGH.test(cls) || !WIDE_ENOUGH.test(cls);
    })
    .map((el) => `<${el.tagName.toLowerCase()} class="${el.getAttribute("class") ?? ""}"> ${(el.textContent ?? "").trim().slice(0, 20)}`);
}
