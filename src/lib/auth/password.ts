// Password hashing (docs/plans/login-plan.md A). node:crypto scrypt only, every constant pinned by password.test.ts.
// Stored as scrypt$<log2 N>$<r>$<p>$<salt b64>$<hash b64>: the parameters travel with the hash, so they can be lowered or
// kept and old hashes still verify (needsRehash tells which to replace at the next sign-in). Raising them above today's
// needs a change of the bounds below too.
// Never logs, and no error carries the password or the stored value.
import crypto from "node:crypto";
import { PasswordTooLongError } from "./errors";
import { createSerialQueue } from "./serial-queue";

export const SCRYPT = { logN: 15, r: 8, p: 1, saltBytes: 16, keyBytes: 32, maxmem: 64 * 1024 * 1024 } as const;
/** Longest password, in code points after NFKC. Checked here, whatever the caller (route, command) already limits. */
export const MAX_PASSWORD_CODE_POINTS = 1024;

type Params = { logN: number; r: number; p: number };

// One scrypt at a time in this process, at most 8 waiting (more = AuthBusyError -> 503).
const MAX_SCRYPT_WAITING = 8;
/** scrypt calls this process holds at once (1 running + the waiting line); the login throttle admits no more than this */
export const MAX_SCRYPT_IN_PROCESS = 1 + MAX_SCRYPT_WAITING;
const queue = createSerialQueue({ maxWaiting: MAX_SCRYPT_WAITING });

/** Passwords are compared after NFKC only (no trimming, no case folding): the same keys typed on any keyboard match. */
export function normalizePassword(password: string): string {
  return password.normalize("NFKC");
}

function tooLong(password: string): boolean {
  // a cheap first look (no NFKC over megabytes): more than 4 UTF-16 units per allowed code point is too long anyway
  if (password.length > 4 * MAX_PASSWORD_CODE_POINTS) return true;
  return [...normalizePassword(password)].length > MAX_PASSWORD_CODE_POINTS;
}

// A stored value is accepted only with parameters up to today's (log2 N <= 17, r <= 8, p = 1), so even a corrupted or
// planted value cannot make one check use more than 2 * 128 * 2^17 * 8 bytes = 256 MiB of maxmem (today's: 64 MiB).
const BOUNDS = { logN: [10, 17], r: [1, 8], p: [1, 1], salt: [16, 64], hash: [16, 64] } as const;

function derive(password: string, salt: Buffer, keyBytes: number, { logN, r, p }: Params): Promise<Buffer> {
  const N = 2 ** logN;
  // scrypt needs about 128 * N * r bytes; Node refuses above maxmem (default 32 MiB, too small for N = 2^15, r = 8)
  const maxmem = Math.max(SCRYPT.maxmem, 2 * 128 * N * r);
  return queue.run(
    () =>
      new Promise<Buffer>((resolve, reject) => {
        crypto.scrypt(normalizePassword(password), salt, keyBytes, { N, r, p, maxmem }, (err, key) => (err ? reject(new Error("password hashing failed")) : resolve(key)));
      }),
  );
}

/** Hash with explicit parameters: for tests of the versioned format. Throws PasswordTooLongError over the cap. */
export async function hashPasswordWith(password: string, params: Params): Promise<string> {
  if (tooLong(password)) throw new PasswordTooLongError(MAX_PASSWORD_CODE_POINTS);
  const salt = crypto.randomBytes(SCRYPT.saltBytes);
  const key = await derive(password, salt, SCRYPT.keyBytes, params);
  return `scrypt$${params.logN}$${params.r}$${params.p}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export function hashPassword(password: string): Promise<string> {
  return hashPasswordWith(password, SCRYPT);
}

type Parsed = Params & { salt: Buffer; hash: Buffer };

/** The parts of a stored value, or null when it is unreadable or outside the bounds. */
function parse(stored: string): Parsed | null {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return null;
  const [logN, r, p] = parts.slice(1, 4).map((s) => (/^\d{1,3}$/.test(s) ? Number(s) : NaN));
  const inRange = (v: number, [lo, hi]: readonly [number, number]) => Number.isInteger(v) && v >= lo && v <= hi;
  if (!inRange(logN, BOUNDS.logN) || !inRange(r, BOUNDS.r) || !inRange(p, BOUNDS.p)) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(parts[4]) || !/^[A-Za-z0-9+/]+={0,2}$/.test(parts[5])) return null;
  const salt = Buffer.from(parts[4], "base64");
  const hash = Buffer.from(parts[5], "base64");
  if (!inRange(salt.length, BOUNDS.salt) || !inRange(hash.length, BOUNDS.hash)) return null;
  return { logN, r, p, salt, hash };
}

/**
 * A hash nobody knows the password of, with today's parameters. An unknown name, a learner without a password, a corrupt
 * stored value and an over-long password are all checked against it, so the answer takes the same scrypt as a real check
 * and cannot tell those cases apart by time.
 */
export const DUMMY_HASH = "scrypt$15$8$1$1aR2gYEjjbdECBMrUJue1A==$x6R+AAQmWYyBw8LE+5WhqRCJiFI9IN0TcVkCa+XGN8c="; // made once from 32 random bytes that were then thrown away
const DUMMY = parse(DUMMY_HASH)!;

export type PasswordCheck = {
  match: boolean;
  /** the stored value could not be read: the caller logs "stored hash unreadable" (no name, no value) for the owner */
  unreadable: boolean;
};

/**
 * Exactly one scrypt, then the answer. `stored = null` (unknown name), an unreadable stored value or a password over the
 * cap: the same work against DUMMY_HASH, then no match. Never throws for a bad stored value (no 500 specific to a name).
 */
export async function checkPassword(password: string, stored: string | null): Promise<PasswordCheck> {
  const parsed = stored === null ? null : parse(stored);
  const unreadable = stored !== null && parsed === null;
  const overCap = tooLong(password);
  const real = parsed !== null && !overCap;
  const target = real ? parsed : DUMMY;
  const key = await derive(overCap ? "" : password, target.salt, target.hash.length, target);
  const same = crypto.timingSafeEqual(key, target.hash);
  return { match: real && same, unreadable };
}

/** True when `password` matches `stored` (see checkPassword). */
export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  return (await checkPassword(password, stored)).match;
}

/** True when `stored` was made with other parameters than today's, or cannot be read (replace it). */
export function needsRehash(stored: string): boolean {
  const parsed = parse(stored);
  if (!parsed) return true;
  const { logN, r, p, salt, hash } = parsed;
  return logN !== SCRYPT.logN || r !== SCRYPT.r || p !== SCRYPT.p || salt.length !== SCRYPT.saltBytes || hash.length !== SCRYPT.keyBytes;
}
