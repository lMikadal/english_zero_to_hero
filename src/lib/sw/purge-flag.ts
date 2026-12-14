// "Purge before the app shows anything" (review 2026-12-14, docs/plans/login-plan.md L.4). The sign-in form sets it when
// the worker's copies of the previous learner's pages could not be purged (and keeps it if it cannot end the new session
// either). While it is set, a signed-in page shows nothing of the app: PurgeGate purges first and clears it only after a
// purge that worked, then loads the page again. A cookie, not localStorage, so the server can read it too and leave the
// app out of the HTML (src/app/layout.tsx); the page reads it as well, for a copy the worker serves offline.
export const PURGE_FLAG_COOKIE = "ezh_purge_required";
const YEAR_SEC = 365 * 86_400;

/** Is the flag set in this Cookie header / document.cookie string? */
export function hasPurgeFlag(cookies: string | undefined | null): boolean {
  if (!cookies) return false;
  return cookies.split(";").some((part) => part.trim() === `${PURGE_FLAG_COOKIE}=1`);
}

export type PurgeFlag = { get(): boolean; set(): void; clear(): void };

export const browserPurgeFlag: PurgeFlag = {
  get: () => hasPurgeFlag(document.cookie),
  set: () => {
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${PURGE_FLAG_COOKIE}=1; Path=/; Max-Age=${YEAR_SEC}; SameSite=Lax${secure}`;
  },
  clear: () => {
    document.cookie = `${PURGE_FLAG_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
  },
};
