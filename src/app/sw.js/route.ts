// GET /sw.js: the service worker (docs/ARCHITECTURE.md 3.2). Rendered per request so the kill switch (SERVICE_WORKER=off,
// src/lib/sw/switch.ts) takes effect on the next `make prod-up` without a rebuild; the version inside is fixed at build time.
// no-cache: the browser revalidates the script on every update check. Like every request it passes the access guard (src/proxy.ts).
import { serviceWorkerScript } from "@/lib/sw/script";
import { serviceWorkerEnabled } from "@/lib/sw/switch";
import { SW_VERSION } from "@/lib/sw/version";

export const dynamic = "force-dynamic";

export function GET(): Response {
  return new Response(serviceWorkerScript({ version: SW_VERSION, enabled: serviceWorkerEnabled(process.env) }), {
    headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache", "service-worker-allowed": "/" },
  });
}
