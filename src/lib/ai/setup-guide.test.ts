// The owner's guide to turning the AI features on (docs/AI_SETUP.md) must not drift from the code: every variable and
// model id it names exists, the cost figures are the ones spend-bounds.ts computes today, the quoted prod-check messages
// are the ones check-env.sh prints, and the screen texts it tells the owner to look for are in the app.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AI_MODELS } from "./config";
import { spendBounds } from "./spend-bounds";

const root = path.resolve(__dirname, "../../..");
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");
const guide = read("docs/AI_SETUP.md");
const configSrc = read("src/lib/ai/config.ts");
const prodExample = read(".env.prod.example");
const devExample = read(".env.example");
const checkEnv = read("scripts/prod/check-env.sh");

/** every file under src/ (the texts the guide quotes must be on a screen) */
function srcText(): string {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) out.push(fs.readFileSync(p, "utf8"));
    }
  };
  walk(path.join(root, "src"));
  return out.join("\n");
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

  it("the screen texts it tells the owner to look for exist in the app", () => {
    const src = srcText();
    for (const text of ["ใช้ไปเดือนนี้", "ตรวจงานเขียน", "ให้ AI ตรวจ", "ตรวจคำตอบ", "บันทึกผล", "ถึงวงเงินเดือนนี้แล้ว", "ไม่ได้ตั้งวงเงินของแอป"]) {
      expect(guide, text).toContain(text);
      expect(src, text).toContain(text);
    }
  });

  it("is linked from the deployment guide and the production example file", () => {
    expect(read("docs/DEPLOYMENT.md")).toContain("AI_SETUP.md");
    expect(prodExample).toContain("docs/AI_SETUP.md");
  });
});
