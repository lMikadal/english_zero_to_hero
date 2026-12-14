// rethrowIfSignedOut without the database screen (no JSX): for the server loaders pages call (src/lib/server/*), whose
// catches the guard in src/app/page-errors.test.ts checks as well. Pages use it through ./page-errors.
import { redirect, unstable_rethrow } from "next/navigation";
import { NotSignedInError } from "@/lib/auth/errors";
import { loginPathFor } from "@/lib/auth/next-path";

/** Throws Next's signals on, and a redirect to /login (next = `here`, the page's own path) for NotSignedInError. */
export function rethrowIfSignedOut(e: unknown, here?: string): void {
  unstable_rethrow(e);
  if (e instanceof NotSignedInError) redirect(here ? loginPathFor(new URL(here, "http://ezh.invalid")) : "/login");
}
