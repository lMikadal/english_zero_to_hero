// The service worker's version: EZH_BUILD_ID, made anew by next.config.ts for every build and inlined at build time.
// "dev" under next dev and tests. A production build without it would serve the same /sw.js for every build (no device
// would ever update), so it fails loudly instead: at `next build`, which loads the route.
const id = process.env.EZH_BUILD_ID;
if (!id && process.env.NODE_ENV === "production") throw new Error("EZH_BUILD_ID is missing from this production build (next.config.ts env)");
export const SW_VERSION = id || "dev";
