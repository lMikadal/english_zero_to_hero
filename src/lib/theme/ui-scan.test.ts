import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findUiViolations, type UiRule } from "./ui-scan";

const rules = (src: string, file = "x.tsx") => findUiViolations(src, file).map((v) => `${v.rule} ${v.token}`);

describe("ui-v3 guard self-test: violations are caught", () => {
  it.each([
    ['<p className="text-xs text-muted leading-[1.6]">ป้าย</p>', "small-text text-xs"],
    ['<p className="text-[13px] leading-[1.6]">ป้าย</p>', "small-text text-[13px]"],
    ['<p className="sm:text-[11px]">x</p>', "small-text sm:text-[11px]"],
    ['<p className="text-[0.75rem]">x</p>', "small-text text-[0.75rem]"],
    ['const C = "rounded-2xl bg-card";', "radius rounded-2xl"],
    ['<div className="rounded-[14px]" />', "radius rounded-[14px]"],
    ['<div className="rounded" />', "radius rounded"],
    ['<div className="rounded-bl-md" />', "radius rounded-bl-md"],
    ['<div className="md:rounded-lg" />', "radius md:rounded-lg"],
    ['<p className="text-sm leading-snug">ไทย</p>', "leading leading-snug"],
    ['<p className="leading-[1.3]">ไทย</p>', "leading leading-[1.3]"],
    ['<h1 className="text-2xl font-semibold">หัวข้อ</h1>', "leading text-2xl (no leading-*)"],
    ['<a href="/x" className="inline-flex min-h-11 items-center">ไป</a>', "target"],
    ['<button className="px-2 text-sm">x</button>', "target"],
    ["<button>x</button>", "target"],
    ['<input type="checkbox" className="size-5" />', "target"],
    ['<Link href="/" className={cn("flex", "px-2")}>x</Link>', "target"],
  ])("flags %s", (src, hit) => {
    expect(rules(src).some((r) => r.startsWith(hit))).toBe(true);
  });
});

describe("ui-v3 guard self-test: what the README allows passes", () => {
  it.each([
    '<p className="text-sm leading-[1.6] text-muted">ข้อความรอง</p>',
    '<h1 className="text-[22px] leading-[1.4] font-semibold">หัวข้อ</h1>',
    '<p className="text-2xl leading-[1.4]">หัวข้อ</p>',
    '<div className="rounded-xl rounded-[12px] rounded-[20px] rounded-t-[20px] rounded-full rounded-none" />',
    '<p className="text-base leading-normal text-xl">x</p>',
    '<button className="flex min-h-11 w-full rounded-xl">ตกลง</button>',
    '<a href="/x" className="inline-flex min-h-11 min-w-11 items-center">ไป</a>',
    '<button className={buttonClass("primary")}>ตกลง</button>',
    "<button className={`${OPTION} ${tone}`}>x</button>",
    '<Link href="/" className={cn("px-2", x)}>x</Link>',
    '<label className="flex min-h-11"><input type="checkbox" className="size-5" /> ทำแล้ว</label>',
    '<input type="hidden" name="x" />',
    '<input className="sr-only" type="radio" />',
    // prose and comments are not class lists
    "// rounded down, like text-xs used to be\nconst n = 1;",
    "/** a rounded-2xl card */ const n = 1;",
  ])("allows %s", (src) => {
    expect(rules(src)).toEqual([]);
  });
});

/**
 * Exceptions the README allows, each with its reason: `file`, `rule` and the exact `token` it excuses. Keep it short:
 * a new screen follows the rules instead of adding a line here.
 */
const ALLOW: { file: string; rule: UiRule; token: string; reason: string }[] = [
  { file: "src/components/ui/button-styles.ts", rule: "small-text", token: "text-[11px]", reason: "ICON_GLYPH: the aria-hidden ▶ ● ■ glyph in front of a chip label is an icon, not text, never Thai" },
  { file: "src/components/exercises/VocabMatch.tsx", rule: "small-text", token: "text-[11px]", reason: "the pair number (1, 2, 3 ...) inside the 20px matched-pair circle: numerals only, aria-hidden" },
  { file: "src/components/exercises/Roleplay.tsx", rule: "radius", token: "rounded-bl-md", reason: "the tail corner of the partner's speech bubble (20px elsewhere): shows who speaks, not a third radius" },
  { file: "src/components/exercises/Roleplay.tsx", rule: "radius", token: "rounded-br-md", reason: "the tail corner of the learner's speech bubble (20px elsewhere): shows who speaks, not a third radius" },
  { file: "src/app/(main)/progress/page.tsx", rule: "leading", token: "text-4xl (no leading-*)", reason: "the big level code (Pre-A1, A1 ... C2) in lang=en: Latin letters and digits, a big number in the README's sense" },
  { file: "src/components/exercises/PhonemeIntro.tsx", rule: "leading", token: "text-5xl (no leading-*)", reason: "one IPA symbol in lang=en-fonipa, never Thai; a short line keeps the sound card compact" },
];

describe("ui-v3 rules hold in every screen (src/**/*.ts, *.tsx)", () => {
  const SELF = new Set(["src/lib/theme/ui-scan.ts"]);
  const walk = (d: string): string[] =>
    fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(d, e.name);
      return e.isDirectory() ? walk(p) : /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
    });
  const files = walk(path.join(process.cwd(), "src"))
    .map((p) => path.relative(process.cwd(), p))
    .filter((p) => !SELF.has(p));
  const found = files.flatMap((f) => findUiViolations(fs.readFileSync(f, "utf8"), f).map((v) => ({ ...v, file: f })));
  const allowed = (v: (typeof found)[number]) => ALLOW.some((a) => a.file === v.file && a.rule === v.rule && a.token === v.token);

  it("scans a non-trivial number of files", () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it.each(["small-text", "radius", "leading", "target"] as const)("%s: no violations outside the allowlist", (rule) => {
    expect(found.filter((v) => v.rule === rule && !allowed(v)).map((v) => `${v.file}:${v.line} ${v.token}`)).toEqual([]);
  });

  it("every allowlist entry still matches something and gives a reason", () => {
    for (const a of ALLOW) {
      expect(a.reason.length, `${a.file} ${a.token}`).toBeGreaterThan(20);
      expect(found.some((v) => v.file === a.file && v.rule === a.rule && v.token === a.token), `${a.file} ${a.token}`).toBe(true);
    }
  });
});
