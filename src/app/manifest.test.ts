import { describe, expect, it } from "vitest";
import { DARK, LIGHT } from "@/lib/pwa/brand-colors";
import { ICONS } from "@/lib/pwa/icon";
import manifest from "./manifest";
import { generateStaticParams } from "./icons/[file]/route";

describe("web app manifest (docs/ARCHITECTURE.md 3.2)", () => {
  const m = manifest();

  it("installs as a standalone Thai app that opens on today's lesson", () => {
    expect(m).toMatchObject({ name: "English Zero to Hero", short_name: "EZH", display: "standalone", start_url: "/today", scope: "/", lang: "th" });
  });

  it("takes its colours from the light-theme tokens", () => {
    expect(m.background_color).toBe(LIGHT.bg);
    expect(m.theme_color).toBe(LIGHT.bg);
    expect(m.theme_color).not.toBe(DARK.bg);
  });

  it("has 192 and 512 icons (any) and a maskable 512, all PNG", () => {
    expect(m.icons).toEqual([
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ]);
  });

  it("every manifest icon is served by the icons route with the size it claims", () => {
    const files = generateStaticParams().map((p) => p.file);
    for (const icon of m.icons ?? []) {
      const file = icon.src.replace("/icons/", "") as keyof typeof ICONS;
      expect(files).toContain(file);
      expect(icon.sizes).toBe(`${ICONS[file].size}x${ICONS[file].size}`);
      expect(icon.purpose).toBe(ICONS[file].purpose);
    }
  });

  it("has the two shortcuts", () => {
    expect(m.shortcuts?.map((s) => [s.name, s.url])).toEqual([
      ["บทเรียนวันนี้", "/today"],
      ["ทบทวนคำศัพท์", "/review"],
    ]);
  });
});
