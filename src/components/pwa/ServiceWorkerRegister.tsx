"use client";

import { useEffect } from "react";

/**
 * Registers the service worker (/sw.js, docs/ARCHITECTURE.md 3.2) in production builds only: under `next dev` it would
 * fight Fast Refresh. `enabled={false}` is the kill switch (SERVICE_WORKER=off): unregister whatever this device has.
 * No UI. Registering again on every page load also asks the browser to check /sw.js for a new version.
 */
export function ServiceWorkerRegister({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    const sw = typeof navigator === "undefined" ? undefined : navigator.serviceWorker;
    if (!sw) return; // not supported, or not a secure origin
    if (enabled) {
      sw.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch((e: unknown) => console.warn("service worker not registered:", e));
    } else {
      sw.getRegistrations()
        .then((all) => Promise.all(all.map((r) => r.unregister())))
        // the page may unregister before the kill worker activates, so the worker's caches are removed here too
        .then(async () => {
          if (typeof caches === "undefined") return;
          for (const name of await caches.keys()) if (name.startsWith("ezh-")) await caches.delete(name);
        })
        .catch((e: unknown) => console.warn("service worker not unregistered:", e));
    }
  }, [enabled]);
  return null;
}
