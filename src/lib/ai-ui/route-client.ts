// What the browser sides of the AI routes share (docs/plans/ai-plan.md 3.6; PR 6 writing, PR 8 conversation). Client-safe.
// Neither goes through the offline queue (plan 1 item 4, D5): an AI answer that waits in a queue is no use, and sending it
// again later costs money again.
import { apiFetch } from "@/lib/api-client/api-fetch";

export type FetchLike = (
  url: string,
  init: { method: "POST"; headers: Record<string, string>; body: string; signal?: AbortSignal },
) => Promise<{ status: number; ok: boolean; headers: { get(name: string): string | null }; json(): Promise<unknown> }>;

/** Through apiFetch: adds the learner-claim header (docs/plans/login-plan.md F.2). */
export const browserFetch: FetchLike = (url, init) => apiFetch(url, init);

export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** The day of a lesson exercise id `dXXX-...` (content/validate.ts refuses an id whose day is not its lesson's day). */
export function dayOfExerciseId(id: string): number | null {
  const m = /^d(\d{3})-/.exec(id);
  if (!m) return null;
  const day = Number(m[1]);
  return day >= 1 && day <= 365 ? day : null;
}

/** POSTs JSON; the status, the Retry-After seconds (a positive integer, else undefined) and the body, or null when it failed. */
export async function postJson(
  fetchImpl: FetchLike, url: string, body: unknown, signal: AbortSignal,
): Promise<{ status: number; ok: boolean; retryAfterSeconds?: number; body: unknown } | null> {
  try {
    const res = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
    const json: unknown = await res.json();
    const seconds = Number(res.headers.get("retry-after"));
    return { status: res.status, ok: res.ok, body: json, ...(Number.isInteger(seconds) && seconds > 0 ? { retryAfterSeconds: seconds } : {}) };
  } catch {
    return null;
  }
}

/** The plan's wording (3.6) for the problems that read the same whatever the feature. */
export const SHARED_TEXT = {
  ai_billing: "เครดิต AI ของบัญชีหมดหรือถึงวงเงินที่ตั้งไว้แล้ว ให้เจ้าของเติมเครดิตหรือปรับวงเงินที่ platform.claude.com คำตอบของคุณบันทึกไว้แล้ว",
  ai_cap_reached: "งบ AI ของเดือนนี้ที่ตั้งไว้ในแอปหมดแล้ว",
  ai_busy: "AI ไม่ว่างตอนนี้ ลองใหม่ในอีกสักครู่",
  unreachable: "ติดต่อ AI ไม่ได้ ลองใหม่อีกครั้ง",
  offline: "ต้องใช้อินเทอร์เน็ต ต่ออินเทอร์เน็ตแล้วลองใหม่ได้",
} as const;

/** ai_busy with the route's Retry-After: when to try again. */
export function busyText(retryAfterSeconds?: number): string {
  if (retryAfterSeconds === undefined || retryAfterSeconds <= 0) return SHARED_TEXT.ai_busy;
  const when = retryAfterSeconds < 60 ? `${retryAfterSeconds} วินาที` : `${Math.ceil(retryAfterSeconds / 60)} นาที`;
  return `AI ไม่ว่างตอนนี้ ลองใหม่ได้ในอีก ${when}`;
}
