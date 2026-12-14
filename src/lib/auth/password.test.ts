// @vitest-environment node
// Password hashing (docs/plans/login-plan.md A): every constant is pinned here, and the stored value is checked against an
// independent scrypt computation, so a silent change of parameters, salt handling or normalisation fails.
import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthBusyError, PasswordTooLongError } from "./errors";
import { checkPassword, DUMMY_HASH, hashPassword, hashPasswordWith, MAX_PASSWORD_CODE_POINTS, needsRehash, normalizePassword, SCRYPT, verifyPassword } from "./password";

const PW = "correct horse battery";
const FORMAT = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([A-Za-z0-9+/=]+)\$([A-Za-z0-9+/=]+)$/;
const parts = (stored: string) => {
  const m = FORMAT.exec(stored);
  if (!m) throw new Error("bad format");
  return { logN: Number(m[1]), r: Number(m[2]), p: Number(m[3]), salt: Buffer.from(m[4], "base64"), hash: Buffer.from(m[5], "base64") };
};

let logged: string[] = [];
beforeEach(() => {
  logged = [];
  for (const k of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, k).mockImplementation((...a: unknown[]) => void logged.push(a.map(String).join(" ")));
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("scrypt parameters", () => {
  it("N = 2^15, r = 8, p = 1, 16-byte salt, 32-byte hash, maxmem 64 MiB", () => {
    expect(SCRYPT).toEqual({ logN: 15, r: 8, p: 1, saltBytes: 16, keyBytes: 32, maxmem: 64 * 1024 * 1024 });
  });
  it("Node's default maxmem (32 MiB) is too small for these parameters, so maxmem must be passed", () => {
    expect(() => crypto.scryptSync("x", "salt", 32, { N: 2 ** 15, r: 8, p: 1 })).toThrow();
    expect(() => crypto.scryptSync("x", "salt", 32, { N: 2 ** 15, r: 8, p: 1, maxmem: SCRYPT.maxmem })).not.toThrow();
  });
});

describe("hashPassword", () => {
  it("stores scrypt$15$8$1$<salt b64>$<hash b64>, equal to an independent scrypt of the NFKC password", async () => {
    const stored = await hashPassword(PW);
    const p = parts(stored);
    expect([p.logN, p.r, p.p, p.salt.length, p.hash.length]).toEqual([15, 8, 1, 16, 32]);
    const expected = crypto.scryptSync(PW.normalize("NFKC"), p.salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    expect(p.hash.equals(expected)).toBe(true);
  });
  it("a new random salt for every password: the same password twice gives two different values", async () => {
    const spy = vi.spyOn(crypto, "randomBytes");
    const a = await hashPassword(PW);
    const b = await hashPassword(PW);
    expect(a).not.toBe(b);
    expect(parts(a).salt.equals(parts(b).salt)).toBe(false);
    expect(spy.mock.calls.filter((c) => c[0] === 16)).toHaveLength(2);
  });
  it("never contains the password", async () => {
    expect(await hashPassword(PW)).not.toContain(PW);
  });
});

describe("verifyPassword", () => {
  it("accepts the right password and refuses a wrong one", async () => {
    const stored = await hashPassword(PW);
    expect(await verifyPassword(PW, stored)).toBe(true);
    expect(await verifyPassword("correct horse batterz", stored)).toBe(false);
    expect(await verifyPassword("", stored)).toBe(false);
  });
  it("compares with crypto.timingSafeEqual, for a right and a wrong password alike", async () => {
    const stored = await hashPassword(PW);
    const spy = vi.spyOn(crypto, "timingSafeEqual");
    await verifyPassword(PW, stored);
    await verifyPassword("wrong password", stored);
    expect(spy).toHaveBeenCalledTimes(2);
  });
  it("normalises the password with NFKC before hashing (full-width forms, both sara am spellings)", async () => {
    expect(normalizePassword("ｐａｓｓ１２３４")).toBe("pass1234");
    const stored = await hashPassword("ｐａｓｓ１２３４");
    expect(await verifyPassword("pass1234", stored)).toBe(true);
    const thai = await hashPassword("รำไทย1234");
    expect(await verifyPassword("รําไทย1234", thai)).toBe(true);
  });
  it("does not trim or case-fold the password (only NFKC)", async () => {
    const stored = await hashPassword("Secret pass ");
    expect(await verifyPassword("secret pass ", stored)).toBe(false);
    expect(await verifyPassword("Secret pass", stored)).toBe(false);
  });
  it("versioned format: a hash made with other parameters still verifies, and is reported as needing a rehash", async () => {
    const old = await hashPasswordWith(PW, { logN: 14, r: 8, p: 1 });
    expect(old.startsWith("scrypt$14$8$1$")).toBe(true);
    expect(await verifyPassword(PW, old)).toBe(true);
    expect(await verifyPassword("nope nope", old)).toBe(false);
    expect(needsRehash(old)).toBe(true);
    expect(needsRehash(await hashPassword(PW))).toBe(false);
  });
  it("a corrupt stored value for a real name: 'wrong' after one scrypt with today's parameters (the dummy), flagged unreadable, never thrown", async () => {
    const b64 = (n: number) => Buffer.alloc(n, 7).toString("base64");
    const bad = [
      "plain-text-pw",
      "scrypt$15$8$1$abc",
      "bcrypt$10$xx$yy$zz$ww",
      `scrypt$99$8$1$${b64(16)}$${b64(32)}`,
      // above today's parameters: a stored string must not be able to ask for more memory than today's hash
      `scrypt$18$8$1$${b64(16)}$${b64(32)}`,
      `scrypt$15$9$1$${b64(16)}$${b64(32)}`,
      `scrypt$15$8$2$${b64(16)}$${b64(32)}`,
      `scrypt$15$8$1$${b64(8)}$${b64(32)}`,
      `scrypt$15$8$1$${b64(16)}$${b64(8)}`,
      `scrypt$15$8$1$${b64(16)}$${b64(100)}`,
    ];
    for (const stored of bad) {
      const spy = vi.spyOn(crypto, "scrypt");
      expect(await checkPassword(PW, stored), stored).toEqual({ match: false, unreadable: true });
      expect(await verifyPassword(PW, stored), stored).toBe(false);
      expect(spy, stored).toHaveBeenCalledTimes(2);
      for (const call of spy.mock.calls) expect(call[3], stored).toEqual({ N: 2 ** 15, r: 8, p: 1, maxmem: SCRYPT.maxmem });
      spy.mockRestore();
      expect(needsRehash(stored), stored).toBe(true);
    }
  });
  it("accepts parameters up to log2 N = 17, r = 8, p = 1 (lower ones still verify)", async () => {
    expect(await checkPassword(PW, await hashPasswordWith(PW, { logN: 12, r: 8, p: 1 }))).toEqual({ match: true, unreadable: false });
  });
  it("checkPassword reports a match and a plain wrong password as readable", async () => {
    const stored = await hashPassword(PW);
    expect(await checkPassword(PW, stored)).toEqual({ match: true, unreadable: false });
    expect(await checkPassword("not it at all", stored)).toEqual({ match: false, unreadable: false });
    expect(await checkPassword(PW, null)).toEqual({ match: false, unreadable: false });
  });
});

describe("password length cap (independent of any route limit)", () => {
  it("is 1024 code points after NFKC", () => {
    expect(MAX_PASSWORD_CODE_POINTS).toBe(1024);
  });
  it("setting a longer password is a typed error that does not repeat the password; exactly the cap is fine", async () => {
    const long = "x".repeat(1025);
    const err = await hashPassword(long).then(
      () => null,
      (e: Error) => e,
    );
    expect(err).toBeInstanceOf(PasswordTooLongError);
    expect(err!.message).not.toContain("xxxxxxxxxx");
    await expect(hashPassword("x".repeat(1024))).resolves.toMatch(/^scrypt\$/);
    // NFKC can lengthen a password: U+FDFA becomes 18 code points
    await expect(hashPassword("ﷺ".repeat(100))).rejects.toBeInstanceOf(PasswordTooLongError);
  });
  it("checking a longer password is simply 'wrong', after the usual one scrypt (dummy), even if it starts with the right one", async () => {
    const stored = await hashPassword("x".repeat(1024));
    const spy = vi.spyOn(crypto, "scrypt");
    expect(await checkPassword("x".repeat(1025), stored)).toEqual({ match: false, unreadable: false });
    expect(await verifyPassword("x".repeat(100_000), stored)).toBe(false);
    expect(spy).toHaveBeenCalledTimes(2);
    for (const call of spy.mock.calls) expect(String(call[0]).length).toBeLessThanOrEqual(1024);
  });
});

describe("unknown names: the dummy hash", () => {
  it("is a valid hash with today's parameters (same cost as a real one)", () => {
    const p = parts(DUMMY_HASH);
    expect([p.logN, p.r, p.p, p.salt.length, p.hash.length]).toEqual([15, 8, 1, 16, 32]);
    expect(needsRehash(DUMMY_HASH)).toBe(false);
  });
  it("verifyPassword(pw, null) runs scrypt once with the same parameters as a real check, then says no", async () => {
    const stored = await hashPassword(PW);
    const spy = vi.spyOn(crypto, "scrypt");
    expect(await verifyPassword(PW, stored)).toBe(true);
    expect(await verifyPassword(PW, null)).toBe(false);
    expect(spy).toHaveBeenCalledTimes(2);
    const [real, dummy] = spy.mock.calls;
    expect(dummy[2]).toBe(real[2]); // key length
    expect(dummy[3]).toEqual(real[3]); // N, r, p, maxmem
    expect(typeof dummy[0]).toBe(typeof real[0]);
  });
});

describe("the scrypt queue", () => {
  it("runs one scrypt at a time; with 1 running and 8 waiting the 10th request is refused with AuthBusyError", async () => {
    const stored = await hashPassword(PW);
    const real = crypto.scrypt;
    let running = 0;
    let peak = 0;
    vi.spyOn(crypto, "scrypt").mockImplementation(((...args: unknown[]) => {
      const cb = args[args.length - 1] as (e: Error | null, k: Buffer) => void;
      running++;
      peak = Math.max(peak, running);
      (real as unknown as (...a: unknown[]) => void)(...args.slice(0, -1), (e: Error | null, k: Buffer) => {
        running--;
        cb(e, k);
      });
    }) as typeof crypto.scrypt);
    const results = await Promise.allSettled(Array.from({ length: 10 }, (_, i) => verifyPassword(i === 0 ? PW : "wrong guess", stored)));
    const busy = results.filter((r) => r.status === "rejected");
    expect(busy).toHaveLength(1);
    expect((busy[0] as PromiseRejectedResult).reason).toBeInstanceOf(AuthBusyError);
    expect(results[0]).toEqual({ status: "fulfilled", value: true });
    expect(peak).toBe(1);
  }, 30_000);
});

describe("no secret in logs", () => {
  it("hashing and checking (right, wrong, unknown, unreadable) writes nothing to the console", async () => {
    const stored = await hashPassword(PW);
    await verifyPassword(PW, stored);
    await verifyPassword("wrong pass", stored);
    await verifyPassword(PW, null);
    await verifyPassword(PW, "garbage").catch(() => {});
    expect(logged).toEqual([]);
  });
});
