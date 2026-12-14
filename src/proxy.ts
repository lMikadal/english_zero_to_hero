// The one place that decides who may use the app. It exports no route filter, so it runs for every request
// (pages, API routes, _next assets, public files), so a new route cannot forget it. See docs/ARCHITECTURE.md.
// Two checks, in order (src/lib/auth/gate.ts): the device allow-list, then a signed-in session for every path that is not
// public (src/lib/auth/public-paths.ts). The session is read from the database here (Node.js runtime, the same pool as the
// pages: spike in docs/plans/login-plan.md E).
import type { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { createDenyLogger } from "@/lib/access/guard";
import { gate } from "@/lib/auth/gate";
import { readSession } from "@/lib/auth/session";

const logDenied = createDenyLogger({ write: (line) => console.warn(line), now: Date.now, windowMs: 60_000, maxPerWindow: 20, maxKeys: 500 });

export function proxy(request: NextRequest): Promise<NextResponse> {
  return gate(request, {
    readSession: (token, now) => readSession(getDb(), token, now),
    now: () => new Date(),
    env: process.env,
    logDenied,
  });
}
