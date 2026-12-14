// The one-at-a-time queue in front of scrypt (docs/plans/login-plan.md A): 1 running, at most 8 waiting, more = AuthBusyError.
import { describe, expect, it } from "vitest";
import { AuthBusyError } from "./errors";
import { createSerialQueue } from "./serial-queue";

function gate() {
  let open!: () => void;
  const p = new Promise<void>((r) => (open = r));
  return { p, open };
}

describe("createSerialQueue", () => {
  it("runs one task at a time, in order", async () => {
    const q = createSerialQueue({ maxWaiting: 8 });
    let running = 0;
    let peak = 0;
    const order: number[] = [];
    const task = (n: number) => async () => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 2));
      order.push(n);
      running--;
      return n;
    };
    const results = await Promise.all([1, 2, 3, 4].map((n) => q.run(task(n))));
    expect(results).toEqual([1, 2, 3, 4]);
    expect(order).toEqual([1, 2, 3, 4]);
    expect(peak).toBe(1);
  });

  it("holds at most 8 waiting behind the running one; the 10th is refused at once with AuthBusyError", async () => {
    const q = createSerialQueue({ maxWaiting: 8 });
    const g = gate();
    const first = q.run(() => g.p.then(() => 0));
    const waiting = Array.from({ length: 8 }, (_, i) => q.run(async () => i + 1));
    expect(q.waiting()).toBe(8);
    await expect(q.run(async () => 99)).rejects.toBeInstanceOf(AuthBusyError);
    g.open();
    expect(await Promise.all([first, ...waiting])).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(q.waiting()).toBe(0);
    await expect(q.run(async () => "free again")).resolves.toBe("free again");
  });

  it("a failing task does not block the queue", async () => {
    const q = createSerialQueue({ maxWaiting: 8 });
    const bad = q.run(async () => {
      throw new Error("boom");
    });
    const good = q.run(async () => "ok");
    await expect(bad).rejects.toThrow("boom");
    await expect(good).resolves.toBe("ok");
  });

  it("AuthBusyError carries the Retry-After the route will send (2 s)", () => {
    expect(new AuthBusyError().retryAfterSec).toBe(2);
  });
});
