// Where the login page sends the learner after signing in (`?next=`): only a path of this app, never another site.
import { describe, expect, it } from "vitest";
import { loginPathFor, safeNextPath } from "./next-path";

describe("safeNextPath", () => {
  it.each([
    ["/", "/"],
    ["/day/1", "/day/1"],
    ["/words?q=cat", "/words?q=cat"],
    ["/checkpoint/30", "/checkpoint/30"],
    ["/settings#x", "/settings"],
    ["/day/1/../2", "/day/2"],
    ["/%2F%2Fevil.example", "/%2F%2Fevil.example"], // an encoded slash stays a path segment of this app
    ["/%5Cevil.example", "/%5Cevil.example"],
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
