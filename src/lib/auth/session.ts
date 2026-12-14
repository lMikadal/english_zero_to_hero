// Sessions (docs/plans/login-plan.md A, D; M1). The token (32 random bytes, base64url) exists only in the device's
// httpOnly cookie; the database keeps sha256(token) as the id. A session lives 365 days from its last renewal, and is
// renewed at most once a day (one UPDATE, and the caller sends a new cookie). Nothing calls this yet (proxy: PR 4).
import crypto from "node:crypto";
import * as q from "@/db/queries/auth";
import type { DbOrTx } from "@/db/types";
import { NoPasswordError } from "./errors";
import { guard } from "./store-guard";

export const SESSION_COOKIE = "ezh_session";
const DAY_MS = 24 * 60 * 60 * 1000;
export const SESSION_TTL_MS = 365 * DAY_MS;
export const RENEW_AFTER_MS = DAY_MS;
/** at most this many expired rows are removed per sign-in (there is no cron) */
export const EXPIRED_SWEEP_LIMIT = 100;

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

export function newSessionToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

/** The shape newSessionToken makes: 43 base64url characters (the proxy can refuse anything else without the database). */
export function isWellFormedToken(token: unknown): token is string {
  return typeof token === "string" && TOKEN_SHAPE.test(token);
}

/** The stored id of a token: its SHA-256, hex. */
export function sessionIdOf(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/** Renew when the last renewal is more than a day old (never when the clock went back). */
export function dueForRenewal(lastSeenAt: Date, now: Date): boolean {
  return now.getTime() - lastSeenAt.getTime() > RENEW_AFTER_MS;
}

/** A new session. Refused (NoPasswordError, nothing written) when the learner has no password row: checked in the INSERT itself. */
export async function createSession(db: DbOrTx, userId: string, now: Date): Promise<{ token: string; expiresAt: Date }> {
  const token = newSessionToken();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  const written = await guard("create session", () => q.insertSessionIfPassword(db, { id: sessionIdOf(token), userId, createdAt: now, lastSeenAt: now, expiresAt }));
  if (!written) throw new NoPasswordError();
  return { token, expiresAt };
}

export type LiveSession = { userId: string; expiresAt: Date; renewed: boolean };

/**
 * The learner of a live token, or null (malformed, unknown, expired). When the last renewal is more than a day old the
 * session is renewed here: `renewed: true` tells the caller to send the cookie again with the new expiry.
 */
export async function readSession(db: DbOrTx, token: string, now: Date): Promise<LiveSession | null> {
  if (!isWellFormedToken(token)) return null;
  const id = sessionIdOf(token);
  const row = await guard("read session", () => q.selectLiveSession(db, id, now));
  if (!row) return null;
  if (!dueForRenewal(row.lastSeenAt, now)) return { userId: row.userId, expiresAt: row.expiresAt, renewed: false };
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  const renewed = await guard("renew session", () => q.renewSessionRow(db, id, now, expiresAt, new Date(now.getTime() - RENEW_AFTER_MS)));
  return renewed ? { userId: row.userId, expiresAt, renewed: true } : { userId: row.userId, expiresAt: row.expiresAt, renewed: false };
}

/** Sign out this device. */
export async function deleteSession(db: DbOrTx, token: string): Promise<void> {
  if (!isWellFormedToken(token)) return;
  await guard("delete session", () => q.deleteSessionById(db, sessionIdOf(token)));
}

/** Sign a learner out everywhere (password changed, phone lost). Returns how many devices were signed out. */
export function deleteUserSessions(db: DbOrTx, userId: string): Promise<number> {
  return guard("delete sessions of a learner", () => q.deleteSessionsOfUser(db, userId));
}

export function deleteExpiredSessions(db: DbOrTx, now: Date, limit = EXPIRED_SWEEP_LIMIT): Promise<number> {
  return guard("delete expired sessions", () => q.deleteExpiredSessionRows(db, now, limit));
}
