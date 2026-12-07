"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { getSyncSink, type HttpSink } from "@/lib/offline/http-sink";

/**
 * The four menu pages of src/app/(main)/: only these are safe to rebuild from the server under the learner. A drill or
 * retest page would swap its items (or turn "blocked") mid-use, a lesson or checkpoint page would lose its place.
 */
const REFRESHABLE = new Set(["/", "/practice", "/progress", "/settings"]);

/**
 * Mounted once in the root layout (docs/ARCHITECTURE.md 5.1): creates the shared offline queue on every page, so what an
 * earlier session left on this device is restored and sent whichever page the learner opens first. When those restored
 * items have all been answered by the server, a menu page is out of date (e.g. a lesson finished offline yesterday):
 * refresh it ONCE. On any other page do nothing: the next navigation renders fresh data. No UI.
 */
export function OfflineQueue({ sink }: { sink?: Pick<HttpSink, "onRestoredSent"> }) {
  const router = useRouter();
  const pathname = usePathname();
  const current = useRef({ router, pathname });
  const refreshed = useRef(false);
  useEffect(() => {
    current.current = { router, pathname };
  }, [router, pathname]);
  useEffect(
    () =>
      (sink ?? getSyncSink()).onRestoredSent(() => {
        if (refreshed.current || !REFRESHABLE.has(current.current.pathname)) return;
        refreshed.current = true;
        current.current.router.refresh();
      }),
    [sink],
  );
  return null;
}
