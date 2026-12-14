// Shared body of the thin route handlers: check -> read -> parse -> validate -> handler -> JSON. All logic lives in the
// handlers. Nothing that fails reaches the client as an empty response: errors become JSON, and the request is
// validated BEFORE the database is touched, so a bad body is a 400 even when Postgres is down.
import { getDb } from "@/db/client";
import { isUnreachable } from "@/db/queries/tx";
import type { Db } from "@/db/types";
import { LEARNER_CLAIM_HEADER } from "@/lib/api-client/learner";
import { getCurrentUserId } from "./current-user";
import type { HandlerResult } from "./attempts-handler";

export const MAX_BODY_BYTES = 1024 * 1024;

/** A handler result with extra response headers (e.g. Retry-After). Cache-Control is always no-store whatever it says. */
export type RouteResult = { status: number; body: unknown; headers?: Record<string, string> };

export type RouteSpec<T> = {
  /** Cheap, database-free check of the parsed body; false answers 400 without touching the database. */
  validate: (body: unknown) => boolean;
  handler: (body: unknown, deps: { db: Db; userId: string; now: Date }) => Promise<HandlerResult<T> | RouteResult>;
};
export type RouteDeps = { getUserId: () => Promise<string>; getDb: () => Db; now: () => Date };
const defaultDeps: RouteDeps = { getUserId: getCurrentUserId, getDb, now: () => new Date() };

const json = (body: unknown, status: number, extra?: Record<string, string>) => {
  const headers = new Headers(extra);
  headers.set("Cache-Control", "no-store");
  return Response.json(body, { status, headers });
};

/** Reads the body as text, giving up as soon as it passes the cap (Content-Length can be missing or wrong). */
async function readCapped(req: Request): Promise<string | null> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * THE one comparison of the page's `learner-claim` header with the current user (docs/plans/login-plan.md F.2).
 *
 * The claim is NOT authentication and never decides who the request is for: that is getCurrentUserId() alone. A claim can
 * only make the server REFUSE: a queued item recorded for learner A must not be stored for B because B is signed in now.
 * Refused with 401 (not 409/400) because every build of the offline queue pauses on 401 and keeps the item, while it drops
 * a batch on other 4xx (src/lib/offline/http-sink.ts).
 *
 * No claim at all is accepted while only one learner can exist (PR 3 of the plan): pages of a build from before the claim
 * (iPhones keep pages open across an update), e2e and curl send none, and they can only be the one learner's. Before a
 * login is enforced (PR 4, decided in the plan L.3) a missing claim becomes a 401 too:
 * an old page's queue pauses on it and keeps its items.
 */
export function claimRefused(claim: string | null, userId: string): boolean {
  return claim !== null && claim !== userId;
}

export async function runJsonRoute<T>(req: Request, spec: RouteSpec<T>, deps: RouteDeps = defaultDeps): Promise<Response> {
  try {
    const type = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (type !== "application/json") return json({ error: "unsupported_media_type" }, 415);
    const text = await readCapped(req);
    if (text === null) return json({ error: "payload_too_large" }, 413);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: "invalid_json" }, 400);
    }
    if (!spec.validate(body)) return json({ error: "invalid_body" }, 400);

    const userId = await deps.getUserId();
    if (claimRefused(req.headers.get(LEARNER_CLAIM_HEADER), userId)) return json({ error: "wrong_learner" }, 401);
    const result = await spec.handler(body, { db: deps.getDb(), userId, now: deps.now() });
    return json(result.body, result.status, "headers" in result ? result.headers : undefined);
  } catch (err) {
    console.error("[api] request failed:", err);
    return isUnreachable(err) ? json({ error: "database_unavailable" }, 503) : json({ error: "internal" }, 500);
  }
}
