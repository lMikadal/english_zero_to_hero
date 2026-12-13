/**
 * ui-v3 guard used by ui-scan.test.ts (part of `make check`). The rules are in design/ui-v3/README.md "ระบบ":
 *
 * - `small-text`: no text under 14px (`text-xs`, `text-[13px]`, `text-[0.75rem]` ...). Thai must never be smaller; the
 *   README's smallest size for any text (secondary text, labels, menu names) is 14px.
 * - `radius`: two radii only: 12px for tappable things (`rounded-xl` or `rounded-[12px]`) and 20px for blocks
 *   (`rounded-[20px]`, also one side of it, e.g. the top of a sheet `rounded-t-[20px]`); circles and pills are
 *   `rounded-full` and do not count as a third value; `rounded-none` removes a radius.
 * - `leading`: no line height under 1.4 (`leading-none`, `leading-tight`, `leading-snug` = 1.375, `leading-[1.2]`), and
 *   no Tailwind size whose built-in line height is under 1.4 (`text-xs`, `text-2xl` and up) without a `leading-*` class
 *   in the same string. The README allows a shorter line only for numbers and ✓ ✗: that goes in the test's allowlist.
 * - `target`: a <button>, <a>, <Link>, <input>, <select> or <textarea> whose class list is written out in the file needs
 *   a 44px height class (`min-h-11` or taller) and a width that is at least 44px or block-level, like the render-time
 *   check `smallTargets` (src/components/exercises/touch-target-check.ts). A hidden input (`sr-only`, `type="hidden"`)
 *   and a class list built elsewhere (`className={x}`, `buttonClass(...)`, `CHIP`) are not judged here.
 *
 * Only string literals are read (through the TypeScript parser), so comments and prose never count. Class names built
 * from pieces (`"text-" + size`) are not seen.
 */
import ts from "typescript";

export type UiRule = "small-text" | "radius" | "leading" | "target";
export type UiViolation = { rule: UiRule; token: string; line: number };

function baseOf(token: string): string {
  let depth = 0;
  let cut = -1;
  for (let i = 0; i < token.length; i++) {
    if (token[i] === "[") depth++;
    else if (token[i] === "]") depth--;
    else if (token[i] === ":" && depth === 0) cut = i;
  }
  return token.slice(cut + 1).replace(/^!|!$/g, "");
}

/** Size in px of a font-size class, or null when it is not one. Named sizes are Tailwind's (1rem = 16px). */
const NAMED_PX: Record<string, number> = { "2xs": 10, xs: 12, sm: 14, base: 16, lg: 18, xl: 20, "2xl": 24, "3xl": 30, "4xl": 36, "5xl": 48, "6xl": 60, "7xl": 72, "8xl": 96, "9xl": 128 };
function fontPx(base: string): number | null {
  const m = /^text-(2xs|xs|sm|base|lg|xl|[2-9]xl)(?:\/.+)?$/.exec(base);
  if (m) return NAMED_PX[m[1]];
  const a = /^text-\[(?:length:)?(\d*\.?\d+)(px|rem)\]$/.exec(base);
  if (a) return a[2] === "px" ? Number(a[1]) : Number(a[1]) * 16;
  return null;
}
/** Named sizes whose own line height is under 1.4: xs 1.333, 2xl 1.333, 3xl 1.2, 4xl 1.111, 5xl and up 1. */
const TIGHT_NAMED = /^text-(?:2xs|xs|[2-9]xl)$/;

const ALLOWED_RADIUS = /^rounded(?:-[trblse]{1,2})?-(?:xl|\[12px\]|\[20px\]|full|none)$/;
const ANY_RADIUS = /^rounded(?:-[trblse]{1,2})?(?:-(?:none|xs|sm|md|lg|xl|[2-9]xl|full|\[[^\]]+\]))?$/;

const TIGHT_LEADING = /^leading-(?:none|tight|snug|\[(\d*\.?\d+)\])$/;

/** Tokens of one class string. */
function classTokens(s: string): string[] {
  return s.split(/\s+/).filter(Boolean);
}

/** Violations of the size, radius and leading rules in one string literal. */
export function findClassViolations(s: string): { rule: UiRule; token: string }[] {
  const out: { rule: UiRule; token: string }[] = [];
  const tokens = classTokens(s);
  const bases = tokens.map(baseOf);
  const hasLeading = bases.some((b) => /^leading-/.test(b));
  bases.forEach((b, i) => {
    const px = fontPx(b.replace(/\/.+$/, ""));
    if (px !== null && px < 14) out.push({ rule: "small-text", token: tokens[i] });
    if (ANY_RADIUS.test(b) && !ALLOWED_RADIUS.test(b)) out.push({ rule: "radius", token: tokens[i] });
    const lead = TIGHT_LEADING.exec(b);
    if (lead && (lead[1] === undefined || Number(lead[1]) < 1.4)) out.push({ rule: "leading", token: tokens[i] });
    if (TIGHT_NAMED.test(b.replace(/\/.+$/, "")) && !hasLeading && !/\/./.test(b)) out.push({ rule: "leading", token: `${tokens[i]} (no leading-*)` });
  });
  return out;
}

const INTERACTIVE_TAGS = new Set(["button", "a", "Link", "input", "select", "textarea"]);
const TALL_ENOUGH = /(^|\s)(min-)?h-(1[1-9]|[2-9]\d)(\s|$)/;
const WIDE_ENOUGH = /(^|\s)((min-)?w-(1[1-9]|[2-9]\d|full)|flex-1|grow|flex|grid|block)(\s|$)/;

function literalText(node: ts.Node): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  return null;
}

/**
 * The class list written inside a className expression: `{ text, complete }`, where `complete` is false when part of it
 * comes from elsewhere (`${FIELD} ...`, `cn(base, x)`), or null when nothing of it is written here (`className={x}`,
 * `buttonClass(...)`): judged where it is defined, or by smallTargets at render time.
 */
function writtenClasses(init: ts.JsxAttribute["initializer"]): { text: string; complete: boolean } | null {
  if (!init) return null;
  if (ts.isStringLiteral(init)) return { text: init.text, complete: true };
  if (!ts.isJsxExpression(init) || !init.expression) return null;
  const e = init.expression;
  const direct = literalText(e);
  if (direct !== null) return { text: direct, complete: true };
  if (ts.isTemplateExpression(e)) return { text: [e.head.text, ...e.templateSpans.map((s) => s.literal.text)].join(" "), complete: false };
  if (ts.isCallExpression(e) && ts.isIdentifier(e.expression) && /^(cn|clsx|twMerge)$/.test(e.expression.text)) {
    const parts: string[] = [];
    let complete = true;
    for (const a of e.arguments) {
      const t = literalText(a);
      if (t !== null) parts.push(t);
      else complete = false;
    }
    return { text: parts.join(" "), complete };
  }
  return null;
}

/** A checkbox or radio inside a <label>: the label row is what the finger taps, not the 20px box. */
function insideLabel(n: ts.Node): boolean {
  for (let p = n.parent; p; p = p.parent) if (ts.isJsxElement(p) && p.openingElement.tagName.getText() === "label") return true;
  return false;
}

function attr(el: ts.JsxOpeningLikeElement, name: string): ts.JsxAttribute | undefined {
  return el.attributes.properties.find((p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText() === name);
}

/** Every violation in one source file (`.ts` or `.tsx`). */
export function findUiViolations(source: string, fileName = "file.tsx"): UiViolation[] {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: UiViolation[] = [];
  const lineOf = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const visit = (n: ts.Node) => {
    const text = literalText(n);
    const pieces = text !== null ? [text] : ts.isTemplateExpression(n) ? [n.head.text, ...n.templateSpans.map((s) => s.literal.text)] : [];
    for (const p of pieces) for (const v of findClassViolations(p)) out.push({ ...v, line: lineOf(n) });
    if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && INTERACTIVE_TAGS.has(n.tagName.getText(sf))) {
      const cls = attr(n, "className");
      const written = cls ? writtenClasses(cls.initializer) : { text: "", complete: true };
      const typeInit = attr(n, "type")?.initializer;
      const type = typeInit && ts.isStringLiteral(typeInit) ? typeInit.text : "";
      const exempt = type === "hidden" || ((type === "checkbox" || type === "radio") && insideLabel(n));
      const big = written !== null && TALL_ENOUGH.test(written.text) && WIDE_ENOUGH.test(written.text);
      if (written !== null && written.complete && !exempt && !/(^|\s)sr-only(\s|$)/.test(written.text) && !big) {
        out.push({ rule: "target", token: `<${n.tagName.getText(sf)} className="${written.text.trim().slice(0, 60)}">`, line: lineOf(n) });
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}
