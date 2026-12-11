// @vitest-environment node
// Tests never reach the Claude API: vitest.network-guard.ts (a setup file of both vitest projects) makes every fetch
// to an anthropic.com host throw before it leaves the machine, and removes any key the container's .env passed in.
// The last test goes through the real adapter and the SDK's own fetch, so a future SDK that captured fetch
// before the guard was installed would fail here.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { blockedRequests, isAnthropicHost } from "../../../vitest.network-guard";
import { createClaudeClient } from "./client";

describe("network guard (no test can spend money)", () => {
  it("recognises anthropic.com and every subdomain, and nothing else", () => {
    for (const u of ["https://api.anthropic.com/v1/messages", "https://anthropic.com", "http://console.anthropic.com/x", "https://API.Anthropic.com:443/", "https://api.anthropic.com./v1/messages", "https://anthropic.com../"]) {
      expect(isAnthropicHost(u), u).toBe(true);
    }
    for (const u of ["https://example.com", "https://notanthropic.com", "https://anthropic.com.evil.test", "http://localhost:3000/api/ai", "/api/ai/writing-feedback"]) {
      expect(isAnthropicHost(u), u).toBe(false);
    }
  });

  it("a direct fetch to the API throws, whatever form the URL takes", async () => {
    await expect(fetch("https://api.anthropic.com/v1/messages", { method: "POST" })).rejects.toThrow(/must not call the Anthropic API/);
    await expect(fetch(new URL("https://api.anthropic.com/v1/models"))).rejects.toThrow(/must not call the Anthropic API/);
    await expect(fetch(new Request("https://console.anthropic.com/"))).rejects.toThrow(/must not call the Anthropic API/);
  });

  it("both vitest projects (unit and integration) load the guard", () => {
    const config = fs.readFileSync(path.resolve(import.meta.dirname, "../../../vitest.config.mts"), "utf8");
    const setupLines = config.split("\n").filter((l) => /setupFiles:/.test(l));
    expect(setupLines).toHaveLength(2);
    for (const l of setupLines) expect(l).toMatch(/setupFiles: \["\.\/vitest\.network-guard\.ts"/);
  });

  it("no API key or auth token is visible to tests (the container's .env could carry the owner's key)", () => {
    expect(process.env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(process.env.ANTHROPIC_AUTH_TOKEN).toBeUndefined();
  });

  it("no ANTHROPIC_* variable at all reaches tests (a base URL from .env would send requests past the host check)", () => {
    const src = fs.readFileSync(path.resolve(import.meta.dirname, "../../../vitest.network-guard.ts"), "utf8");
    expect(src).toMatch(/startsWith\("ANTHROPIC_"\)/);
    expect(Object.keys(process.env).filter((k) => k.startsWith("ANTHROPIC_"))).toEqual([]);
  });

  it("the real adapter ignores ANTHROPIC_BASE_URL and ANTHROPIC_LOG: the host is fixed and the SDK logs nothing", async () => {
    process.env.ANTHROPIC_BASE_URL = "http://127.0.0.1:9/proxy";
    process.env.ANTHROPIC_LOG = "debug";
    const logged: unknown[] = [];
    const spies = (["debug", "info", "log", "warn", "error"] as const).map((m) => vi.spyOn(console, m).mockImplementation((...a) => void logged.push(a)));
    try {
      const before = blockedRequests.length;
      const result = await createClaudeClient({ apiKey: "dummy-value-for-the-guard-test" }).complete({
        model: "claude-haiku-5-5",
        system: "test",
        messages: [{ role: "user", content: "hello" }],
        maxTokens: 16,
        effort: "low",
      });
      expect(result).toEqual({ kind: "error", code: "ai_unavailable" });
      expect(blockedRequests.slice(before).length).toBeGreaterThanOrEqual(1);
      expect(logged).toEqual([]);
    } finally {
      for (const s of spies) s.mockRestore();
      delete process.env.ANTHROPIC_BASE_URL;
      delete process.env.ANTHROPIC_LOG;
    }
  }, 15_000);

  it("the real adapter's request (through the SDK's own fetch) is blocked and comes back as an error code", async () => {
    const before = blockedRequests.length;
    const port = createClaudeClient({ apiKey: "dummy-value-for-the-guard-test" });
    const result = await port.complete({
      model: "claude-haiku-5-5",
      system: "test",
      messages: [{ role: "user", content: "hello" }],
      maxTokens: 16,
      effort: "low",
    });
    expect(result).toEqual({ kind: "error", code: "ai_unavailable" });
    const hits = blockedRequests.slice(before);
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits.every((h) => h === "api.anthropic.com")).toBe(true);
  }, 15_000);
});
