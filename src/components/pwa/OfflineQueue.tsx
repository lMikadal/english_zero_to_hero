"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { bindPageLearner, type QueueLearner } from "@/lib/api-client/learner";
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
 * refresh it ONCE. On any other page do nothing: the next navigation renders fresh data. No UI of its own.
 *
 * It WRAPS the page and binds the page's learner while it renders (docs/plans/login-plan.md F.2): a parent renders before
 * its children, so the first getSyncSink() or apiFetch() of anything on the page already belongs to that learner.
 */
export function OfflineQueue({ learner, sink, children }: { learner: QueueLearner | null; sink?: Pick<HttpSink, "onRestoredSent">; children?: ReactNode }) {
  bindPageLearner(learner); // idempotent; does nothing on the server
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
  return children;
}
