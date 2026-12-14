// What a server page or layout does with an error it caught (docs/plans/login-plan.md E "หน้าต้องไม่กลืน"). Every catch under
// src/app calls one of these two (src/app/page-errors.test.ts fails otherwise), and only loadErrorScreen renders the
// database error screen:
// - Next's own signals thrown inside a try (redirect, notFound, the dynamic-render bail-out) are thrown on, never swallowed;
// - NotSignedInError (the session ended between the proxy and the page) becomes a redirect to /login, not "cannot reach
//   the database";
// - anything else is the page's own business (rethrowIfSignedOut returns) or the database screen (loadErrorScreen).
import type { ReactElement } from "react";
import { DbErrorScreen } from "@/components/ui/DbErrorScreen";
import { rethrowIfSignedOut } from "./signed-out";

export { rethrowIfSignedOut };

/** rethrowIfSignedOut first; otherwise logs the error and returns the database error screen with a retry of `retryHref`. */
export function loadErrorScreen(e: unknown, retryHref: string, opts: { underNav?: boolean; log?: string } = {}): ReactElement<{ retryHref: string; underNav?: boolean }> {
  rethrowIfSignedOut(e, retryHref);
  console.error(opts.log ?? "Cannot read this page's data:", e);
  return opts.underNav ? <DbErrorScreen retryHref={retryHref} underNav /> : <DbErrorScreen retryHref={retryHref} />;
}
