// Password hashing (docs/plans/login-plan.md A). node:crypto scrypt only, every constant pinned by password.test.ts.
// Stored as scrypt$<log2 N>$<r>$<p>$<salt b64>$<hash b64>: the parameters travel with the hash, so they can be raised
// later and old hashes still verify (needsRehash tells which to replace at the next sign-in).
// Never logs, and no error carries the password or the stored value.
import crypto from "node:crypto";
import { createSerialQueue } from "./serial-queue";

export const SCRYPT = { logN: 15, r: 8, p: 1, saltBytes: 16, keyBytes: 32, maxmem: 64 * 1024 * 1024 } as const;

type Params = { logN: number; r: number; p: number };

// One scrypt at a time in this process, at most 8 waiting (more = AuthBusyError -> 503).
const queue = createSerialQueue({ maxWaiting: 8 });

/** Passwords are compared after NFKC only (no trimming, no case folding): the same keys typed on any keyboard match. */
export function normalizePassword(password: string): string {
  return password.normalize("NFKC");
}

// a stored value from the database is trusted, but these bounds keep a corrupted one from asking for gigabytes
const BOUNDS = { logN: [10, 20], r: [1, 32], p: [1, 16] } as const;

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

/** Hash with explicit parameters: for tests of the versioned format, and for raising the cost later. */
export async function hashPasswordWith(password: string, params: Params): Promise<string> {
  const salt = crypto.randomBytes(SCRYPT.saltBytes);
  const key = await derive(password, salt, SCRYPT.keyBytes, params);
  return `scrypt$${params.logN}$${params.r}$${params.p}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export function hashPassword(password: string): Promise<string> {
  return hashPasswordWith(password, SCRYPT);
}

type Parsed = Params & { salt: Buffer; hash: Buffer };

function parse(stored: string): Parsed {
  const unreadable = () => new Error("the stored password hash is unreadable");
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") throw unreadable();
  const [logN, r, p] = parts.slice(1, 4).map((s) => (/^\d{1,3}$/.test(s) ? Number(s) : NaN));
  const inRange = (v: number, [lo, hi]: readonly [number, number]) => Number.isInteger(v) && v >= lo && v <= hi;
  if (!inRange(logN, BOUNDS.logN) || !inRange(r, BOUNDS.r) || !inRange(p, BOUNDS.p)) throw unreadable();
  const salt = Buffer.from(parts[4], "base64");
  const hash = Buffer.from(parts[5], "base64");
  if (salt.length < 16 || hash.length < 16 || hash.length > 64) throw unreadable();
  return { logN, r, p, salt, hash };
}

/**
 * A hash nobody knows the password of, with today's parameters. An unknown name (or a learner without a password) is
 * checked against it, so the answer takes the same scrypt as a real check and cannot tell names apart by time.
 */
export const DUMMY_HASH = "scrypt$15$8$1$1aR2gYEjjbdECBMrUJue1A==$x6R+AAQmWYyBw8LE+5WhqRCJiFI9IN0TcVkCa+XGN8c="; // made once from 32 random bytes that were then thrown away

/** True when `password` matches `stored`. `stored = null` (unknown name): the same work against DUMMY_HASH, then false. */
export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  const target = parse(stored ?? DUMMY_HASH);
  const key = await derive(password, target.salt, target.hash.length, target);
  const same = crypto.timingSafeEqual(key, target.hash);
  return stored !== null && same;
}

/** True when `stored` was made with other parameters than today's (replace it at the next successful sign-in). */
export function needsRehash(stored: string): boolean {
  const { logN, r, p, salt, hash } = parse(stored);
  return logN !== SCRYPT.logN || r !== SCRYPT.r || p !== SCRYPT.p || salt.length !== SCRYPT.saltBytes || hash.length !== SCRYPT.keyBytes;
}
