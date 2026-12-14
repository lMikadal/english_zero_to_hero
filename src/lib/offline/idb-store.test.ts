// The IndexedDB adapter against a small fake of the parts of IndexedDB it uses (the real thing runs in e2e/offline.spec.ts).
// iOS can close the connection while the app is in the background (review item 6): the adapter must reopen it.
import { describe, expect, it } from "vitest";
import { createIdbQueueStore } from "./idb-store";
import type { QueueRecord } from "./queue-store";

type Handler = (() => void) | null;
const later = (fn: () => void) => setTimeout(fn, 0);

class FakeConn {
  closed = false;
  onclose: Handler = null;
  onversionchange: Handler = null;
  /** The next N transaction() calls throw InvalidStateError (a connection the system killed without telling). */
  dead = 0;
  constructor(private rows: Map<string, unknown>, private stores: Set<string>) {}
  objectStoreNames = { contains: (n: string) => this.stores.has(n) };
  createObjectStore(n: string) {
    this.stores.add(n);
  }
  close() {
    this.closed = true;
  }
  transaction() {
    if (this.closed || this.dead > 0) {
      this.dead = Math.max(0, this.dead - 1);
      throw new DOMException("The database connection is closing.", "InvalidStateError");
    }
    const rows = this.rows;
    const req = <T,>(result: T) => ({ result });
    const tx = {
      oncomplete: null as Handler, onerror: null as Handler, onabort: null as Handler, error: null,
      objectStore: () => ({
        getAllKeys: () => req([...rows.keys()].sort()),
        getAll: () => req([...rows.keys()].sort().map((k) => rows.get(k))),
        put: (r: QueueRecord) => void rows.set(r.id, r),
        delete: (k: string) => void rows.delete(k),
        clear: () => void rows.clear(),
        // a cursor over a snapshot of the keys, in key order; each step runs before the transaction completes (as in IndexedDB)
        openCursor: () => {
          const keys = [...rows.keys()].sort();
          const r = { result: null as unknown, onsuccess: null as Handler };
          let i = 0;
          const step = () => {
            const key = keys[i++];
            r.result = key === undefined ? null : { key, value: rows.get(key), delete: () => void rows.delete(key), continue: () => queueMicrotask(step) };
            r.onsuccess?.();
          };
          queueMicrotask(step);
          return r;
        },
      }),
    };
    later(() => tx.oncomplete?.());
    return tx as unknown as IDBTransaction;
  }
}

function fakeFactory() {
  const rows = new Map<string, unknown>();
  const stores = new Set<string>();
  const conns: FakeConn[] = [];
  let block = 0;
  const factory = {
    open: () => {
      const conn = new FakeConn(rows, stores);
      conns.push(conn);
      const r = { result: conn, error: null, onupgradeneeded: null as Handler, onsuccess: null as Handler, onerror: null as Handler, onblocked: null as Handler };
      later(() => {
        if (block > 0) {
          block -= 1;
          r.onblocked?.();
          later(() => r.onsuccess?.()); // the other tab let go later
          return;
        }
        if (!stores.has("queue")) r.onupgradeneeded?.();
        r.onsuccess?.();
      });
      return r;
    },
  };
  return { factory: factory as unknown as IDBFactory, rows, conns, stores, blockNext: () => void (block += 1) };
}

/** A record as the build before learners were recorded wrote it (no `learner`): the store keeps whatever value it is given. */
const rec = (id: string, at = 1): QueueRecord => ({ id, at, seq: 0, entry: { kind: "attempt", item: { id } as never } }) as unknown as QueueRecord;

describe("createIdbQueueStore", () => {
  it("writes, reads back, deletes (twice is fine) and clears one learner's records", async () => {
    const f = fakeFactory();
    const s = createIdbQueueStore(f.factory);
    await s.put(rec("b"));
    await s.put(rec("a"));
    expect((await s.load()).map((r) => r.key)).toEqual(["a", "b"]);
    await s.remove("a");
    await s.remove("a");
    expect((await s.load()).map((r) => r.key)).toEqual(["b"]);
    await s.clearLearner("local");
    expect(await s.load()).toEqual([]);
    expect(f.conns).toHaveLength(1); // one connection reused
  });

  // docs/plans/login-plan.md F.2 (PR 3): records carry their learner; there is no "clear everything" any more.
  it("clearLearner deletes only that learner's records (records with no learner are the local learner's) in one transaction", async () => {
    const f = fakeFactory();
    const s = createIdbQueueStore(f.factory);
    const b = { ...rec("b"), learner: { id: "b2", name: "บี" } };
    const l = { ...rec("l"), learner: { id: "local", name: "x" } };
    const broken = { ...rec("x"), learner: { id: 7 } } as unknown as QueueRecord;
    for (const r of [rec("old"), b, l, broken]) await s.put(r);
    await s.clearLearner("b2");
    expect((await s.load()).map((r) => r.key)).toEqual(["l", "old", "x"]);
    await s.clearLearner("local");
    expect((await s.load()).map((r) => r.key)).toEqual(["x"]); // nobody's: kept
    expect("clear" in s).toBe(false);
  });

  it("opens the SAME database version as the build before learners were recorded: no upgrade, so nothing can be lost to one", async () => {
    // The learner lives inside each record, not in the schema. Raising the version would make every page still open from
    // the previous build fail to open the queue (VersionError: it asks for 1) and a revert of this PR could never open it again.
    const f = fakeFactory();
    const versions: unknown[] = [];
    const open = f.factory.open.bind(f.factory);
    (f.factory as unknown as { open: (n: string, v: number) => unknown }).open = (n: string, v: number) => (versions.push(v), open(n, v));
    const s = createIdbQueueStore(f.factory);
    await s.load();
    expect(versions).toEqual([1]);
  });

  it("an existing queue written by the previous build (records without a learner) is read back unchanged", async () => {
    const f = fakeFactory();
    const before = [rec("a", 1), rec("b", 2)];
    for (const r of before) f.rows.set(r.id, structuredClone(r));
    f.stores.add("queue"); // the database already exists
    const s = createIdbQueueStore(f.factory);
    expect(await s.load()).toEqual(before.map((r) => ({ key: r.id, value: r })));
  });

  it("reopens after the system closed the connection (onclose)", async () => {
    const f = fakeFactory();
    const s = createIdbQueueStore(f.factory);
    await s.put(rec("a"));
    f.conns[0].closed = true;
    f.conns[0].onclose?.();
    await s.put(rec("b"));
    expect(f.conns).toHaveLength(2);
    expect([...f.rows.keys()].sort()).toEqual(["a", "b"]);
  });

  it("a transaction refused with InvalidStateError reopens once and retries; twice in a row is reported", async () => {
    const f = fakeFactory();
    const s = createIdbQueueStore(f.factory);
    await s.put(rec("a"));
    f.conns[0].dead = 1;
    await s.put(rec("b"));
    expect(f.conns).toHaveLength(2);
    expect(f.rows.has("b")).toBe(true);
    f.conns[1].dead = 1;
    const next = f.factory.open; // the reopened connection is dead too
    (f.factory as unknown as { open: () => unknown }).open = () => {
      const r = next.call(f.factory, "", 1) as unknown as { result: FakeConn };
      r.result.dead = 1;
      return r;
    };
    await expect(s.put(rec("c"))).rejects.toThrow(/closing/);
  });

  it("a blocked open is reported; the connection that arrives afterwards is closed, and the next call opens again", async () => {
    const f = fakeFactory();
    const s = createIdbQueueStore(f.factory);
    f.blockNext();
    await expect(s.load()).rejects.toThrow(/blocked/);
    await new Promise((r) => setTimeout(r, 5));
    expect(f.conns[0].closed).toBe(true);
    await s.put(rec("a"));
    expect(f.conns).toHaveLength(2);
    expect(f.rows.has("a")).toBe(true);
  });
});
