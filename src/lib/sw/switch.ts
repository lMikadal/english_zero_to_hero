// The kill switch (docs/DEPLOYMENT.md): SERVICE_WORKER=off in .env.prod, then `make prod-up`. Read per request on the
// server, so no rebuild is needed. Only unset, empty or "on" means on: a typo turns the worker off, never on.
export function serviceWorkerEnabled(env: Record<string, string | undefined>): boolean {
  const v = (env.SERVICE_WORKER ?? "").trim().toLowerCase();
  return v === "" || v === "on";
}
