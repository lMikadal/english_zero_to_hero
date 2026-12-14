// The browser's QueueStore: one IndexedDB database, one object store keyed by the record id (docs/ARCHITECTURE.md 5.1).
// No library. Exercised for real by e2e/offline.spec.ts ("offline answers survive closing the page"); the sink's rules are
// unit-tested with an in-memory fake (http-sink.persist.test.ts). Nothing here runs until a method is called, so importing
// it during SSR is safe. Every failure is a rejected promise; the sink logs it once and keeps the queue in memory.
import { recordOwner } from "@/lib/api-client/learner";
import type { QueueRecord, QueueStore } from "./queue-store";

export const QUEUE_DB = "ezh-offline-queue";
export const QUEUE_STORE = "queue";
/**
 * Stays 1. What a record holds (e.g. its `learner`, login plan PR 3) lives inside the record, not in the schema, so it needs
 * no upgrade. Raising it would make every page still open from an earlier build fail to open the queue (it asks for a lower
 * version: VersionError, the queue falls back to memory only) and a revert could never open the database again.
 */
const VERSION = 1;

const isInvalidState = (e: unknown) => typeof e === "object" && e !== null && (e as { name?: unknown }).name === "InvalidStateError";

export function createIdbQueueStore(factory: IDBFactory = indexedDB): QueueStore {
  let db: Promise<IDBDatabase> | null = null;

  /** Forget the cached connection (closed by the system, e.g. iOS while the app was in the background) so the next call reopens. */
  const drop = (p: Promise<IDBDatabase> | null) => {
    if (db === p) db = null;
  };

  const open = (): Promise<IDBDatabase> => {
    if (db) return db;
    const p: Promise<IDBDatabase> = new Promise<IDBDatabase>((resolve, reject) => {
      let settled = false;
      const req = factory.open(QUEUE_DB, VERSION);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(QUEUE_STORE)) req.result.createObjectStore(QUEUE_STORE, { keyPath: "id" });
      };
      req.onsuccess = () => {
        const conn = req.result;
        if (settled) {
          conn.close(); // arrived after we gave up (blocked): nobody uses it
          return;
        }
        settled = true;
        if (!conn.objectStoreNames.contains(QUEUE_STORE)) {
          conn.close();
          reject(new Error(`IndexedDB ${QUEUE_DB} has no store ${QUEUE_STORE}`));
          return;
        }
        conn.onclose = () => drop(p); // closed by the system: reopen on the next call
        // another tab upgrading the database: let it, and open again on the next call
        conn.onversionchange = () => {
          conn.close();
          drop(p);
        };
        resolve(conn);
      };
      req.onerror = () => {
        if (settled) return;
        settled = true;
        reject(req.error ?? new Error("IndexedDB open failed"));
      };
      req.onblocked = () => {
        if (settled) return;
        settled = true;
        reject(new Error("IndexedDB open blocked"));
      };
    });
    db = p;
    p.catch(() => drop(p)); // try again next time (the sink has already stopped trusting the store)
    return p;
  };

  /**
   * Runs `fn` in one transaction and resolves when the transaction has COMMITTED (not just when the request succeeded).
   * A connection the system closed (InvalidStateError when starting the transaction) is reopened once before failing.
   */
  async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => () => T, retried = false): Promise<T> {
    const pending = open();
    const conn = await pending;
    let tx: IDBTransaction;
    try {
      tx = conn.transaction(QUEUE_STORE, mode);
    } catch (e) {
      if (retried || !isInvalidState(e)) throw e;
      drop(pending);
      return run(mode, fn, true);
    }
    return new Promise<T>((resolve, reject) => {
      const result = fn(tx.objectStore(QUEUE_STORE));
      tx.oncomplete = () => resolve(result());
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
    });
  }

  return {
    load: () =>
      run("readonly", (s) => {
        const keys = s.getAllKeys();
        const values = s.getAll();
        return () =>
          keys.result.flatMap((key, i) => (typeof key === "string" ? [{ key, value: values.result[i] as unknown }] : []));
      }),
    put: (record: QueueRecord) =>
      run("readwrite", (s) => {
        s.put(record);
        return () => undefined;
      }),
    remove: (key: string) =>
      run("readwrite", (s) => {
        s.delete(key);
        return () => undefined;
      }),
    clearLearner: (learnerId: string) =>
      run("readwrite", (s) => {
        // one transaction: read each record and delete this learner's (records with no learner are the local learner's)
        const cursor = s.openCursor();
        cursor.onsuccess = () => {
          const c = cursor.result;
          if (!c) return;
          if (recordOwner(c.value)?.id === learnerId) c.delete();
          c.continue();
        };
        return () => undefined;
      }),
  };
}
