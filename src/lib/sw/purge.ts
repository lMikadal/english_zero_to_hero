// The page side of the service worker's "generation" purge (docs/plans/login-plan.md F.3). Client-safe, no imports.
// Login and logout (PR 4) call it and wait before going on, so no copy of the previous learner's pages is served to the next
// one. It never hangs the page: no worker = nothing to clear; no answer within PURGE_TIMEOUT_MS (an older worker that does
// not know "ezh-purge": iPhones keep old workers and pages alive across an update) = go on, logged.

export const PURGE_TIMEOUT_MS = 3_000;

type PortLike = { postMessage(m: unknown): void };
type ControllerLike = { postMessage(message: unknown, transfer: PortLike[]): void };
export type PurgeResult = "done" | "no-worker" | "timeout" | "failed";

const defaultContainer = () => (typeof navigator === "undefined" ? undefined : (navigator.serviceWorker as unknown as { controller: ControllerLike | null } | undefined));

export function purgePageCaches(deps: { container?: { controller: ControllerLike | null } } = { container: defaultContainer() }): Promise<PurgeResult> {
  const worker = deps.container?.controller ?? null;
  if (worker === null) return Promise.resolve("no-worker");
  return new Promise<PurgeResult>((resolve) => {
    const channel = new MessageChannel();
    let finished = false;
    const finish = (r: PurgeResult, why?: unknown) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      channel.port1.close();
      if (r !== "done") console.warn(`service worker purge: ${r}; going on`, why ?? "");
      resolve(r);
    };
    const timer = setTimeout(() => finish("timeout"), PURGE_TIMEOUT_MS);
    channel.port1.onmessage = (e: MessageEvent) => finish(e.data === "done" ? "done" : "failed", e.data);
    try {
      worker.postMessage({ type: "ezh-purge" }, [channel.port2]);
    } catch (e) {
      finish("failed", e);
    }
  });
}
