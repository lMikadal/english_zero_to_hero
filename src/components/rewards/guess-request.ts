// POST /api/rewards/guess from the rewards page. Never through the offline queue (the learner needs the answer now); the
// caller keeps the same request id when it sends the same guess again after a network failure.
import { apiFetch } from "@/lib/api-client/api-fetch";
import { API_REWARDS, type GuessRequest, type GuessResponse } from "@/lib/rewards/contract";

/** `ok`: the server judged it; `refused`: a 4xx with its code; `network`: nothing usable came back (safe to resend). */
export type GuessOutcome = { status: "ok"; body: GuessResponse } | { status: "refused"; error: string } | { status: "network" };

type FetchLike = (url: string, init: { method: "POST"; headers: Record<string, string>; body: string }) => Promise<{ status: number; ok: boolean; json(): Promise<unknown> }>;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isTotals = (v: unknown) => isObject(v) && typeof v.balance === "number" && typeof v.lifetime === "number" && typeof v.level === "number";
function isGuessResponse(v: unknown): v is GuessResponse {
  if (!isObject(v)) return false;
  if (v.correct === false) return true;
  return v.correct === true && typeof v.picture === "number" && typeof v.word === "string" && typeof v.meaningTh === "string" &&
    (v.nextPicture === null || typeof v.nextPicture === "number") && isTotals(v.rewards);
}

export function postGuess(fetchImpl: FetchLike = (url, init) => apiFetch(url, init)) {
  return async (r: GuessRequest): Promise<GuessOutcome> => {
    try {
      const res = await fetchImpl(API_REWARDS.guess, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(r) });
      if (res.status === 400 || res.status === 409) {
        const body = await res.json().catch(() => null);
        return { status: "refused", error: isObject(body) && typeof body.error === "string" ? body.error : "invalid_body" };
      }
      if (!res.ok) return { status: "network" };
      const body = await res.json();
      return isGuessResponse(body) ? { status: "ok", body } : { status: "network" };
    } catch {
      return { status: "network" };
    }
  };
}
