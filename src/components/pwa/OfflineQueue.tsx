"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { getSyncSink, type HttpSink } from "@/lib/offline/http-sink";

/**
 * Mounted once in the root layout (docs/ARCHITECTURE.md 5.1): creates the shared offline queue on every page, so what an
 * earlier session left on this device is restored and sent whichever page the learner opens first. When those restored
 * items have all been answered by the server, the server-rendered page is out of date (e.g. a lesson finished offline
 * yesterday): refresh it ONCE. No UI.
 */
export function OfflineQueue({ sink }: { sink?: Pick<HttpSink, "onRestoredSent"> }) {
  const router = useRouter();
  const routerRef = useRef(router);
  const refreshed = useRef(false);
  useEffect(() => {
    routerRef.current = router;
  }, [router]);
  useEffect(
    () =>
      (sink ?? getSyncSink()).onRestoredSent(() => {
        if (refreshed.current) return;
        refreshed.current = true;
        routerRef.current.refresh();
      }),
    [sink],
  );
  return null;
}
