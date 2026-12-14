// The ONE way the browser calls the app's API (docs/plans/login-plan.md F.2). Client-safe. It adds the `learner-claim`
// header (the page's learner, learner.ts) so the server can refuse a request recorded for a different learner; the claim is
// not authentication (see learner.ts). src/lib/api-client/fetch-guard.test.ts fails when other code calls fetch directly.
import { LEARNER_CLAIM_HEADER, pageLearner } from "./learner";

export type ApiInit = Omit<RequestInit, "headers"> & { headers?: Record<string, string> };

/** Only this app's own API gets a claim: never another origin, never a page. */
const isOwnApi = (url: string) => url.startsWith("/api/");

/**
 * fetch(url, init) with `learner-claim: <the page's learner>` added for this app's /api/ URLs. A claim the caller already set
 * is kept (the offline queue claims the learner each item was recorded for); no learner bound (null) = no claim.
 */
export function apiFetch(url: string, init: ApiInit = {}): Promise<Response> {
  const headers: Record<string, string> = { ...init.headers };
  const learner = pageLearner();
  if (isOwnApi(url) && !(LEARNER_CLAIM_HEADER in headers) && learner !== null) headers[LEARNER_CLAIM_HEADER] = learner.id;
  if (!isOwnApi(url)) delete headers[LEARNER_CLAIM_HEADER];
  return fetch(url, { ...init, headers });
}
