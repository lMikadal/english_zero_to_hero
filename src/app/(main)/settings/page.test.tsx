import { conversationAvailable } from "@/lib/ai/conversation/available";
import { missingLangEn, thaiUnderEn } from "@/components/exercises/a11y-check";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SettingsPage, { dynamic } from "./page";

const jar = vi.hoisted(() => ({ value: undefined as string | undefined, speed: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => {
      const value = n === "ezh-theme" ? jar.value : n === "ezh-speed" ? jar.speed : undefined;
      return value ? { name: n, value } : undefined;
    },
  }),
}));
const profile = vi.hoisted(() => ({ accent: "us" as "us" | "uk" | Error }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/server/current-user", () => ({ getCurrentUserId: async () => "local" }));
vi.mock("@/db/queries/progress", () => ({
  getProfile: async () => {
    if (profile.accent instanceof Error) throw profile.accent;
    return { accent: profile.accent };
  },
}));

describe("Settings page", () => {
  beforeEach(() => {
    jar.value = undefined;
    jar.speed = undefined;
    profile.accent = "us";
    for (const name of ["ANTHROPIC_API_KEY", "AI_WRITING_ENABLED", "AI_CONVERSATION_ENABLED", "AI_WRITING_MODEL", "AI_CONVERSATION_MODEL", "AI_MONTHLY_CAP_USD", "AI_CLIENT"]) {
      vi.stubEnv(name, "");
    }
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("one quiet line says the AI features are not set up when there is no key (no button, no key field)", async () => {
    const { container } = render(await SettingsPage());
    const line = screen.getByText(/ยังไม่ได้ตั้งค่า/).closest("p")!;
    expect(line).toHaveTextContent("AI: ยังไม่ได้ตั้งค่า ตรวจงานเขียนปิดอยู่ ฝึกสนทนาปิดอยู่");
    expect(line.querySelector('[lang="en"]')).toHaveTextContent("AI");
    expect(container.querySelectorAll("input:not([type=radio])")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /AI|คีย์/ })).toBeNull();
  });

  it("says which feature is on, from the server's settings, and never shows the key or the model", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
    vi.stubEnv("AI_WRITING_ENABLED", "true");
    vi.stubEnv("AI_WRITING_MODEL", "claude-haiku-5-5");
    const { container } = render(await SettingsPage());
    expect(screen.getByText(/ตรวจงานเขียนเปิดอยู่/).closest("p")).toHaveTextContent("AI: ตรวจงานเขียนเปิดอยู่ ฝึกสนทนาปิดอยู่");
    expect(container.textContent).not.toContain("test-key-not-real");
    expect(container.textContent).not.toContain("claude-haiku");
  });

  it.each([
    ["no key", {}],
    ["key, switch on, no model", { ANTHROPIC_API_KEY: "test-key-not-real", AI_CONVERSATION_ENABLED: "true" }],
    ["key, model, switch off", { ANTHROPIC_API_KEY: "test-key-not-real", AI_CONVERSATION_MODEL: "claude-haiku-5-5" }],
    ["on", { ANTHROPIC_API_KEY: "test-key-not-real", AI_CONVERSATION_ENABLED: "true", AI_CONVERSATION_MODEL: "claude-haiku-5-5" }],
    ["on but a bad shared setting", { ANTHROPIC_API_KEY: "test-key-not-real", AI_CONVERSATION_ENABLED: "true", AI_CONVERSATION_MODEL: "claude-haiku-5-5", AI_MONTHLY_CAP_USD: "lots" }],
  ] as const)("the conversation part of the line is exactly what the roleplay screens use (conversationAvailable): %s", async (_name, env) => {
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    render(await SettingsPage());
    const line = screen.getByText(/ฝึกสนทนา/).closest("p")!;
    expect(/ฝึกสนทนาเปิดอยู่/.test(line.textContent ?? "")).toBe(conversationAvailable(process.env));
  });

  it("has the accent of the learner's profile and the listening speed of this device", async () => {
    profile.accent = "uk";
    jar.speed = "slow";
    render(await SettingsPage());
    expect(screen.getByRole("radiogroup", { name: "สำเนียงเสียงอ่าน" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "อังกฤษ" })).toBeChecked();
    expect(screen.getByRole("radiogroup", { name: "ความเร็วของปุ่มฟัง" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "ช้าลงเล็กน้อย" })).toBeChecked();
  });

  it("when the profile cannot be read, only the accent choice is left out", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    profile.accent = new Error("db down");
    render(await SettingsPage());
    expect(screen.queryByRole("radiogroup", { name: "สำเนียงเสียงอ่าน" })).toBeNull();
    expect(screen.getByText(/อ่านค่าสำเนียงไม่ได้/)).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "ธีม" })).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "ความเร็วของปุ่มฟัง" })).toBeInTheDocument();
    error.mockRestore();
  });

  it("has the title as h1, the theme picker, and no redundant back link (the main nav is in the layout)", async () => {
    render(await SettingsPage());
    expect(screen.getByRole("heading", { level: 1, name: "ตั้งค่า" })).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "ธีม" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /กลับ/ })).not.toBeInTheDocument();
  });

  it("links to the install guide (the only link on the page)", async () => {
    render(await SettingsPage());
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "/install");
    expect(links[0]).toHaveTextContent("วิธีติดตั้งแอปลงหน้าจอโฮม");
  });

  it("keeps Thai out of lang=en and every Latin text under lang=en", async () => {
    const { container } = render(await SettingsPage());
    expect(missingLangEn(container)).toEqual([]);
    expect(thaiUnderEn(container)).toEqual([]);
  });

  it("has the waiting-queue card, absent while nothing waits", async () => {
    const { PendingQueueCard } = await import("@/components/settings/PendingQueueCard");
    const page = (await SettingsPage()) as unknown as { props: { children: { type: unknown }[] } };
    expect(page.props.children.some((c) => c && c.type === PendingQueueCard)).toBe(true);
    render(await SettingsPage());
    expect(screen.queryByRole("region", { name: "รายการที่รอส่ง" })).toBeNull();
  });

  it("is rendered on every request (the AI status comes from the server's environment, never baked in at build time)", () => {
    expect(dynamic).toBe("force-dynamic");
  });

  it("defaults to ตามเครื่อง without a cookie", async () => {
    render(await SettingsPage());
    expect(screen.getByRole("radio", { name: "ตามเครื่อง" })).toBeChecked();
  });

  it("shows the stored choice from the cookie", async () => {
    jar.value = "dark";
    render(await SettingsPage());
    expect(screen.getByRole("radio", { name: "มืด" })).toBeChecked();
  });

  it("ignores a garbage cookie", async () => {
    jar.value = "neon";
    render(await SettingsPage());
    expect(screen.getByRole("radio", { name: "ตามเครื่อง" })).toBeChecked();
  });
});
