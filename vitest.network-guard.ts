// Setup file of both vitest projects (vitest.config.mts): no test can reach the Claude API or spend money.
// 1. Any fetch to anthropic.com or a subdomain throws before it leaves the machine. The SDK uses the global fetch
//    (read when a client is constructed, which is always after this file runs), so its requests are blocked too;
//    src/lib/ai/network-guard.test.ts proves it through the real adapter.
// 2. Every ANTHROPIC_* variable is removed from the environment (a base URL would send requests past the host check): `docker compose run app` loads .env, which may hold
//    the owner's real key, and nothing in a test may pick it up.
// Only the host name of a blocked request is recorded (never the path, headers or body).

export const blockedRequests: string[] = [];

/** true for anthropic.com and every subdomain; relative URLs (the app's own routes) are never blocked */
export function isAnthropicHost(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/\.+$/, ""); // "api.anthropic.com." is the same host
  } catch {
    return false;
  }
  return host === "anthropic.com" || host.endsWith(".anthropic.com");
}

function urlOf(input: unknown): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  if (typeof input === "object" && input !== null && "url" in input && typeof input.url === "string") return input.url;
  return String(input);
}

const GUARD = Symbol.for("ezh.anthropicNetworkGuard");
type Guarded = typeof fetch & { [GUARD]?: true };

if (typeof globalThis.fetch === "function" && !(globalThis.fetch as Guarded)[GUARD]) {
  const original = globalThis.fetch;
  const guarded: Guarded = (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = urlOf(input);
    if (isAnthropicHost(url)) {
      blockedRequests.push(new URL(url).hostname.toLowerCase());
      return Promise.reject(new Error("Blocked by vitest.network-guard.ts: tests must not call the Anthropic API"));
    }
    return original(input, init);
  };
  guarded[GUARD] = true;
  globalThis.fetch = guarded;
}

// every variable the SDK reads (key, auth token, base URL, custom headers, log level, ...), not only the key
for (const key of Object.keys(process.env)) if (key.startsWith("ANTHROPIC_")) delete process.env[key];
