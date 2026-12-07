// The browser's QueueStore: one IndexedDB database, one object store keyed by the record id (docs/ARCHITECTURE.md 5.1).
// No library. Exercised for real by e2e/offline.spec.ts ("offline answers survive closing the page"); the sink's rules are
// unit-tested with an in-memory fake (http-sink.persist.test.ts). Nothing here runs until a method is called, so importing
// it during SSR is safe. Every failure is a rejected promise; the sink logs it once and keeps the queue in memory.
import type { QueueRecord, QueueStore } from "./queue-store";

export const QUEUE_DB = "ezh-offline-queue";
export const QUEUE_STORE = "queue";
const VERSION = 1;

export function createIdbQueueStore(factory: IDBFactory = indexedDB): QueueStore {
  let db: Promise<IDBDatabase> | null = null;

  const open = (): Promise<IDBDatabase> =>
    (db ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = factory.open(QUEUE_DB, VERSION);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(QUEUE_STORE)) req.result.createObjectStore(QUEUE_STORE, { keyPath: "id" });
      };
      req.onsuccess = () => {
        const conn = req.result;
        if (!conn.objectStoreNames.contains(QUEUE_STORE)) {
          conn.close();
          reject(new Error(`IndexedDB ${QUEUE_DB} has no store ${QUEUE_STORE}`));
          return;
        }
        // another tab upgrading the database: let it, and open again on the next call
        conn.onversionchange = () => {
          conn.close();
          db = null;
        };
        resolve(conn);
      };
      req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
      req.onblocked = () => reject(new Error("IndexedDB open blocked"));
    }).catch((e: unknown) => {
      db = null; // try again next time (the sink has already stopped trusting the store)
      throw e;
    }));

  /** Runs `fn` in one transaction and resolves when the transaction has COMMITTED (not just when the request succeeded). */
  async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => () => T): Promise<T> {
    const conn = await open();
    return new Promise<T>((resolve, reject) => {
      const tx = conn.transaction(QUEUE_STORE, mode);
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
  };
}
