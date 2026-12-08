"use client";

import { useEffect } from "react";

/**
 * Asks the service worker to store today's lesson page (worker.ts, "ezh-warm") while the home page is open and online, so
 * the lesson opens later with no connection. No UI. Production builds only, like the worker itself. `ready` waits for the
 * worker to be active, so this also works on the very first visit.
 */
export function WarmLesson({ day }: { day: number }) {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    const sw = typeof navigator === "undefined" ? undefined : navigator.serviceWorker;
    if (!sw || navigator.onLine === false) return;
    let cancelled = false;
    sw.ready
      .then((reg) => {
        if (!cancelled) reg.active?.postMessage({ type: "ezh-warm", url: `/day/${day}` });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [day]);
  return null;
}
