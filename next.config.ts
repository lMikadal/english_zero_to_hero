import { randomBytes } from "node:crypto";
import type { NextConfig } from "next";

// A new id for every build (this file is evaluated once per `next build`): the service worker's version
// (src/lib/sw/version.ts), so each build is a new worker that replaces the old one and its caches. Inlined at build time.
const buildId = `${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}-${randomBytes(4).toString("hex")}`;

const nextConfig: NextConfig = {
  output: "standalone",
  // the e2e container reaches the dev server as http://app:3000
  allowedDevOrigins: ["app", "e2e-target"],
  env: { EZH_BUILD_ID: buildId },
};

export default nextConfig;
