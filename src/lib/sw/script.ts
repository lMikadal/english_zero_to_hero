// Builds the text of /sw.js from the functions in worker.ts and strategy.ts (their source, via toString), so the code the
// unit tests run is the code the browser runs. The version is part of the text: a new build = a different script = the
// browser installs the new worker, which deletes the old caches (docs/ARCHITECTURE.md 3.2).
import { strategyFor } from "./strategy";
import { killWorkerMain, workerMain, type WorkerConfig } from "./worker";

export const OFFLINE_URL = "/~offline";
/** Stored pages (navigations) kept per version; the oldest go first. */
export const PAGE_LIMIT = 50;
/** Stored client-side navigation payloads kept per version. */
export const RSC_LIMIT = 100;
/** A page or payload whose network answer takes longer than this is served from its stored copy, if there is one. */
export const SOFT_TIMEOUT_MS = 7_000;
/** A page with no stored copy waits this long in all before the offline page. */
export const HARD_TIMEOUT_MS = 20_000;

export function serviceWorkerScript({ version, enabled }: { version: string; enabled: boolean }): string {
  const head = `// English Zero to Hero service worker. version: ${JSON.stringify(version)}. Source: src/lib/sw/worker.ts\n`;
  if (!enabled) return `${head}// SERVICE_WORKER=off: this worker removes itself and every cache.\n(${killWorkerMain.toString()})(self);\n`;
  const cfg: WorkerConfig = { version, offlineUrl: OFFLINE_URL, pageLimit: PAGE_LIMIT, rscLimit: RSC_LIMIT, softTimeoutMs: SOFT_TIMEOUT_MS, hardTimeoutMs: HARD_TIMEOUT_MS };
  return `${head}(${workerMain.toString()})(self, (${strategyFor.toString()}), ${JSON.stringify(cfg)});\n`;
}
