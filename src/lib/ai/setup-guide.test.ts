// The owner's guide to turning the AI features on (docs/AI_SETUP.md) must not drift from the code: every variable and
// model id it names exists, the cost figures are the ones spend-bounds.ts computes today, the quoted prod-check messages
// are the ones check-env.sh prints, and the screen texts it tells the owner to look for are in the app.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import ts from "typescript";
import { CONVERSATION_MAX_TURNS } from "@/lib/conversation/contract";
import { AI_MODELS } from "./config";
import { PRICES } from "./pricing";
import { AI_HOURLY_LIMITS } from "./rate-limit";
import { spendBounds } from "./spend-bounds";

const root = path.resolve(__dirname, "../../..");
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");
const guide = read("docs/AI_SETUP.md");
const configSrc = read("src/lib/ai/config.ts");
const prodExample = read(".env.prod.example");
const devExample = read(".env.example");
const checkEnv = read("scripts/prod/check-env.sh");

/**
 * The UI strings of src/ (non-test .ts/.tsx): string literals, template pieces and JSX text, read with the TypeScript
 * parser, so a comment that happens to contain a text does not count as the text being on a screen.
 */
function uiStrings(): string[] {
  const out: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) out.push(node.text);
    else if (ts.isJsxText(node)) out.push(node.text.trim());
    ts.forEachChild(node, visit);
  };
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
        visit(ts.createSourceFile(p, fs.readFileSync(p, "utf8"), ts.ScriptTarget.Latest, true, e.name.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS));
      }
    }
  };
  walk(path.join(root, "src"));
  return out;
}

const usd4 = (micro: number) => `$${(micro / 1_000_000).toFixed(4)}`;
const usd2 = (micro: number) => `$${(Math.ceil(micro / 10_000) / 100).toFixed(2)}`;

describe("docs/AI_SETUP.md", () => {
  it("names only variables the app reads (config.ts) or the example files list (file names such as AI_EVAL.md aside)", () => {
    const names = new Set(guide.match(/\b(?:ANTHROPIC|AI)_[A-Z_]*[A-Z]\b(?!\.md)/g) ?? []);
    expect(names.size).toBeGreaterThan(0);
    for (const name of names) {
      const known = configSrc.includes(`"${name}"`) || new RegExp(`^${name}=`, "m").test(prodExample);
      expect(known, name).toBe(true);
    }
  });

  it("names only model ids the app accepts, and gives the exact lines with the chosen model for both features", () => {
    const ids = new Set(guide.match(/\bclaude-[a-z0-9-]*[a-z0-9]\b/g) ?? []);
    for (const id of ids) expect(AI_MODELS as readonly string[], id).toContain(id);
    for (const line of ["AI_WRITING_ENABLED=true", "AI_WRITING_MODEL=claude-haiku-5-5", "AI_CONVERSATION_ENABLED=true", "AI_CONVERSATION_MODEL=claude-haiku-5-5", "ANTHROPIC_API_KEY="]) {
      expect(guide, line).toMatch(new RegExp(`^\\s*${line.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "m"));
    }
    // the example files have every one of those variables (the guide says "find the line")
    for (const name of ["ANTHROPIC_API_KEY", "AI_WRITING_ENABLED", "AI_WRITING_MODEL", "AI_CONVERSATION_ENABLED", "AI_CONVERSATION_MODEL", "AI_MONTHLY_CAP_USD"]) {
      expect(prodExample).toMatch(new RegExp(`^${name}=`, "m"));
      expect(devExample).toMatch(new RegExp(`^${name}=`, "m"));
    }
  });

  it("states the Haiku cost bounds that spend-bounds.ts computes today", () => {
    const b = spendBounds("claude-haiku-5-5");
    for (const figure of [usd4(b.writing.call), usd4(b.conversation.call), usd4(b.conversation.conversation), usd4(b.writing.hour), usd4(b.conversation.hour), usd2(b.writing.month), usd2(b.conversation.month)]) {
      expect(guide, figure).toContain(figure);
    }
    // the worked example: 5 checks and 1 full conversation a day for 30 days, every call at its most expensive
    expect(guide).toContain(usd2(30 * (5 * b.writing.call + b.conversation.conversation)));
  });

  it("quotes the real cost per check of the eval (docs/AI_EVAL.md)", () => {
    const perCheck = read("docs/AI_EVAL.md").match(/\| cost per check \| (\$[0-9.]+) \|/)?.[1];
    expect(perCheck).toBeDefined();
    expect(guide).toContain(perCheck!);
  });

  it("quotes prod-check messages exactly as check-env.sh prints them", () => {
    const quoted = [
      ["AI_WRITING_ENABLED=true but AI_WRITING_MODEL is empty", "AI_${feature}_ENABLED=true but AI_${feature}_MODEL is empty"],
      ["AI_WRITING_ENABLED=true but ANTHROPIC_API_KEY is empty", "AI_${feature}_ENABLED=true but ANTHROPIC_API_KEY is empty"],
      ["AI_WRITING_MODEL in .env.prod is not a known model id", "AI_${feature}_MODEL in $file is not a known model id"],
    ];
    for (const [inGuide, inScript] of quoted) {
      expect(guide, inGuide).toContain(inGuide);
      expect(checkEnv, inScript).toContain(inScript);
    }
  });

  it("the screen texts it tells the owner to look for are UI strings of the app (not comments)", () => {
    const strings = uiStrings();
    const inUi = (text: string) => strings.some((s) => s.includes(text));
    // a comment is not a screen: Roleplay.tsx names the chat button only in a comment with this phrase
    expect(read("src/components/exercises/Roleplay.tsx")).toContain("appears under the saved answer");
    expect(inUi("appears under the saved answer")).toBe(false);
    for (const text of ["ใช้ไปเดือนนี้", "ตรวจงานเขียน", "ให้ AI ตรวจ", "ตรวจคำตอบ", "บันทึกผล", "คุยต่อกับ AI", "ถึงวงเงินเดือนนี้แล้ว", "ไม่ได้ตั้งวงเงินของแอป", "วงเงินของแอปใช้ร่วมกันทั้งบ้าน", "ทั้งบ้านใช้ไปเดือนนี้"]) {
      expect(guide, text).toContain(text);
      expect(inUi(text), text).toBe(true);
    }
    // the chat counts down from the turn limit of the contract
    expect(strings.some((s) => s.startsWith("เหลืออีก "))).toBe(true);
    expect(guide).toContain(`เหลืออีก ${CONVERSATION_MAX_TURNS} รอบ`);
  });

  it("states the limits of the code: turns per conversation and calls per hour", () => {
    expect(guide).toContain(`${CONVERSATION_MAX_TURNS} รอบ`);
    expect(guide).toContain(`ตรวจงานเขียน ${AI_HOURLY_LIMITS.writing} ครั้งต่อชั่วโมง`);
    expect(guide).toContain(`คุย ${AI_HOURLY_LIMITS.conversation} รอบต่อชั่วโมง`);
  });

  it("compares other models with Haiku only by the price ratios of pricing.ts", () => {
    const haiku = PRICES["claude-haiku-5-5"].standard;
    for (const model of ["claude-sonnet-5-5", "claude-opus-5-5"] as const) {
      const c = PRICES[model].standard;
      const ratio = c.input / haiku.input;
      expect(c.output / haiku.output, model).toBe(ratio);
      expect(guide, model).toContain(`${model}\` ราคาต่อ token ${ratio} เท่า`);
    }
    expect(guide).not.toMatch(/20\s*[–-]\s*40/);
  });

  it("is linked from the deployment guide and the production example file", () => {
    expect(read("docs/DEPLOYMENT.md")).toContain("AI_SETUP.md");
    expect(prodExample).toContain("docs/AI_SETUP.md");
  });
});
