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
  return { factory: factory as unknown as IDBFactory, rows, conns, blockNext: () => void (block += 1) };
}

const rec = (id: string, at = 1): QueueRecord => ({ id, at, seq: 0, entry: { kind: "attempt", item: { id } as never } });

describe("createIdbQueueStore", () => {
  it("writes, reads back, deletes (twice is fine) and clears", async () => {
    const f = fakeFactory();
    const s = createIdbQueueStore(f.factory);
    await s.put(rec("b"));
    await s.put(rec("a"));
    expect((await s.load()).map((r) => r.key)).toEqual(["a", "b"]);
    await s.remove("a");
    await s.remove("a");
    expect((await s.load()).map((r) => r.key)).toEqual(["b"]);
    await s.clear();
    expect(await s.load()).toEqual([]);
    expect(f.conns).toHaveLength(1); // one connection reused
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
