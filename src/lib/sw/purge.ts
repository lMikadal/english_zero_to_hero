// The page side of the service worker's "generation" purge (docs/plans/login-plan.md F.3). Client-safe, no imports.
// Login and logout (PR 4) call it and wait before going on, so no copy of the previous learner's pages is served to the next
// one. It never hangs the page:
// - no worker controls the page: nothing serves copies ("no-worker");
// - the worker answers "done" within PURGE_TIMEOUT_MS: "done";
// - it answers "failed" (it could not keep its new generation), does not answer (an older worker that does not know
//   "ezh-purge": iPhones keep old workers and pages alive across an update) or cannot be asked: the page clears things
//   itself, like the kill switch: unregisters the worker and deletes every ezh-* cache ("cleared-by-page"; the next page
//   load registers a fresh worker);
// - and if even that fails: "not-purged". The caller must then NOT go on to show the next learner anything (PR 4: the login
//   page stays and says so).

export const PURGE_TIMEOUT_MS = 3_000;

type PortLike = { postMessage(m: unknown): void };
type ControllerLike = { postMessage(message: unknown, transfer: PortLike[]): void };
type ContainerLike = { controller: ControllerLike | null; getRegistrations?(): Promise<readonly { unregister(): Promise<boolean> }[]> };
type CachesLike = { keys(): Promise<string[]>; delete(name: string): Promise<boolean> };
export type PurgeResult = "done" | "no-worker" | "cleared-by-page" | "not-purged";
export type PurgeDeps = { container?: ContainerLike; caches?: CachesLike };

function browserDeps(): PurgeDeps {
  return {
    container: typeof navigator === "undefined" ? undefined : (navigator.serviceWorker as unknown as ContainerLike | undefined),
    caches: typeof caches === "undefined" ? undefined : caches,
  };
}

/** Asks the worker; "done", or why not. */
function ask(worker: ControllerLike): Promise<"done" | "failed" | "timeout"> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    let finished = false;
    const finish = (r: "done" | "failed" | "timeout") => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      channel.port1.close();
      resolve(r);
    };
    const timer = setTimeout(() => finish("timeout"), PURGE_TIMEOUT_MS);
    channel.port1.onmessage = (e: MessageEvent) => finish(e.data === "done" ? "done" : "failed");
    try {
      worker.postMessage({ type: "ezh-purge" }, [channel.port2]);
    } catch {
      finish("failed");
    }
  });
}

/** The kill switch's clean-up, from the page: no worker, no ezh-* cache. */
async function clearFromPage(deps: PurgeDeps): Promise<boolean> {
  try {
    for (const r of (await deps.container?.getRegistrations?.()) ?? []) await r.unregister();
    if (!deps.caches) return false;
    for (const name of await deps.caches.keys()) if (name.startsWith("ezh-")) await deps.caches.delete(name);
    return true;
  } catch {
    return false;
  }
}

export async function purgePageCaches(deps: PurgeDeps = browserDeps()): Promise<PurgeResult> {
  const worker = deps.container?.controller ?? null;
  if (worker === null) return "no-worker";
  const answer = await ask(worker);
  if (answer === "done") return "done";
  const cleared = await clearFromPage(deps);
  console.warn(`service worker purge: ${answer}; ${cleared ? "cleared by the page instead" : "the page could not clear either"}`);
  return cleared ? "cleared-by-page" : "not-purged";
}
