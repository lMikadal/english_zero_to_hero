// Where the login page sends the learner after signing in (`?next=`): only a path of this app, never another site.
import { describe, expect, it } from "vitest";
import { loginPathFor, needsHttpsForLogin, safeNextPath, sameOriginHref } from "./next-path";

describe("safeNextPath", () => {
  it.each([
    ["/", "/"],
    ["/day/1", "/day/1"],
    ["/words?q=cat", "/words?q=cat"],
    ["/checkpoint/30", "/checkpoint/30"],
    ["/settings#x", "/settings"],
    ["/day/1/../2", "/day/2"],
  ])("%s -> %s", (raw, want) => {
    expect(safeNextPath(raw)).toBe(want);
  });

  it.each([
    null,
    undefined,
    "",
    "day/1",
    "//evil.example",
    "//evil.example/day/1",
    "/\\evil.example",
    "\\\\evil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    "/ /evil.example",
    "https://evil.example",
    "http:evil.example",
    "javascript:alert(1)",
    "%2F%2Fevil.example",
    "%2f%2fevil.example",
    // review 2026-12-14: an encoded slash or backslash is refused anywhere (a decoder further on could make it "//")
    "/%2F%2Fevil.example",
    "/%5Cevil.example",
    "/%0a/evil.example",
    "。/evil.example",
    "/login",
    "/login?next=%2Fday%2F1",
    "/api/attempts",
    "/x".repeat(2000),
  ])("refuses %j (goes home)", (raw) => {
    expect(safeNextPath(raw as string | null | undefined)).toBe("/");
  });

  it("takes the first value when the query had several", () => {
    expect(safeNextPath(["/day/2", "//evil.example"])).toBe("/day/2");
    expect(safeNextPath(["//evil.example", "/day/2"])).toBe("/");
  });
});

describe("loginPathFor", () => {
  it("names the page that was asked for, without the RSC marker", () => {
    expect(loginPathFor(new URL("http://h/day/3"))).toBe("/login?next=%2Fday%2F3");
    expect(loginPathFor(new URL("http://h/words?q=cat&_rsc=abc"))).toBe("/login?next=%2Fwords%3Fq%3Dcat");
    expect(loginPathFor(new URL("http://h/?_rsc=1"))).toBe("/login");
    expect(loginPathFor(new URL("http://h/"))).toBe("/login");
  });
  it("never puts a path the login page would refuse into next", () => {
    expect(loginPathFor(new URL("http://h/login"))).toBe("/login");
    expect(loginPathFor(new URL("http://h/api/attempts"))).toBe("/login");
  });
  it("round-trips through safeNextPath", () => {
    const p = loginPathFor(new URL("http://h/words/v-cat?from=bank"));
    expect(safeNextPath(new URL(p, "http://h").searchParams.get("next"))).toBe("/words/v-cat?from=bank");
  });
});

// review 2026-12-14: dot segments and encoded dots are resolved by the URL parser, so a value that looks like a path can
// NORMALISE to "//host" (a protocol-relative URL = another site). The normalised result is what is checked.
describe("safeNextPath: inputs that normalise to another site", () => {
  const SITE = "https://app.example";
  it.each([
    "/.//evil.com",
    "/a/..//evil.com",
    "/..//evil.com",
    "/%2e//evil.com",
    "/x/%2e%2e//evil.com",
    "/./%2e//evil.com/x?y=1",
    "/\\evil",
    "/%5Cevil",
    "/%5cevil",
    "/%09/evil",
    "/x/..%2f%2fevil.com",
  ])("%j is refused (\"/\")", (raw) => {
    expect(safeNextPath(raw)).toBe("/");
  });
  it.each(["/@evil.com", "/login?next=%2F%2Fevil.com", "/login?next=/login?next=//evil", "/settings?next=//evil.com", "/a//b"])(
    "%j never leaves the app",
    (raw) => {
      const out = safeNextPath(raw);
      expect(out.startsWith("/")).toBe(true);
      expect(out.startsWith("//")).toBe(false);
      expect(out).not.toMatch(/\\/);
      expect(new URL(out, SITE).origin).toBe(SITE);
    },
  );
  it("nesting /login in next goes home, not into a loop", () => {
    expect(safeNextPath("/login?next=%2Fsettings")).toBe("/");
  });
  it("the result never starts with two slashes, whatever the input (fuzz of dot and slash pieces)", () => {
    const parts = ["/", ".", "..", "%2e", "%2E", "%2e%2e", "a", "//", "evil.com", "%2f", "%5c", "?", "#"];
    const rnd = (n: number) => Math.floor(Math.random() * n);
    for (let i = 0; i < 3000; i++) {
      let raw = "/";
      for (let k = 0; k < 1 + rnd(7); k++) raw += parts[rnd(parts.length)];
      const out = safeNextPath(raw);
      expect(out.startsWith("//"), raw).toBe(false);
      expect(new URL(out, SITE).origin, raw).toBe(SITE);
    }
  });
});

describe("loginPathFor never builds a next that leaves the app", () => {
  it("a page URL whose path normalised to //evil.com gets plain /login", () => {
    const url = new URL("http://app.example/.//evil.com");
    expect(loginPathFor(url)).toBe("/login");
  });
});

describe("sameOriginHref (the client's last check before location.replace)", () => {
  const ORIGIN = "https://pim.tail1234.ts.net";
  it("a path of this app becomes a full URL of this origin", () => {
    expect(sameOriginHref("/day/3?x=1", ORIGIN)).toBe(`${ORIGIN}/day/3?x=1`);
  });
  it.each(["//evil.com", "https://evil.com/", "/.//evil.com", "/\\evil", "javascript:alert(1)", "", "/login"])("%j goes home", (raw) => {
    expect(sameOriginHref(raw, ORIGIN)).toBe(`${ORIGIN}/`);
  });
});

// review 2026-12-14: the session cookie is Secure for every device but this machine, so a plain-http address seen from
// another device silently drops it and sign-in seems to bounce back to /login.
describe("needsHttpsForLogin", () => {
  it.each([
    ["http:", "100.101.102.103"],
    ["http:", "pim.tail1234.ts.net"],
    ["http:", "192.168.1.20"],
    ["http:", "my-pc"],
  ])("%s//%s: needs the https address", (protocol, host) => {
    expect(needsHttpsForLogin(protocol, host)).toBe(true);
  });
  it.each([
    ["https:", "pim.tail1234.ts.net"],
    ["http:", "localhost"],
    ["http:", "127.0.0.1"],
    ["http:", "[::1]"],
    ["http:", "::1"],
  ])("%s//%s: fine", (protocol, host) => {
    expect(needsHttpsForLogin(protocol, host)).toBe(false);
  });
});
