// Signs the e2e owner in ONCE before the specs and saves the session cookie (login PR 4). Fails loudly when sign-in does not
// work: every spec after it would only see /login.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { request, type FullConfig } from "@playwright/test";
import { AUTH_STATE, E2E_OWNER } from "./helpers/auth";

export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL;
  const api = await request.newContext({ baseURL });
  try {
    const res = await api.post("/api/auth/login", { data: { name: E2E_OWNER.name, password: E2E_OWNER.password } });
    if (res.status() !== 200) throw new Error(`e2e global setup: signing in as ${E2E_OWNER.name} returned ${res.status()}: ${await res.text()}`);
    mkdirSync(dirname(AUTH_STATE), { recursive: true });
    await api.storageState({ path: AUTH_STATE });
  } finally {
    await api.dispose();
  }
}
