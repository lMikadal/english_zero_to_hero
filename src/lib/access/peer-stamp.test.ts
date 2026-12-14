// @vitest-environment node
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { installPeerStamp } from "./peer-stamp";

let server: http.Server;
let port: number;

beforeAll(async () => {
  installPeerStamp();
  installPeerStamp(); // idempotent: a second install must not double-wrap
  server = http.createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ proxy: req.headers["x-ezh-proxy"], peer: req.headers["x-ezh-peer"], xff: req.headers["x-ezh-xff"], rawXff: req.headers["x-forwarded-for"], count: req.rawHeaders.filter((h) => h.toLowerCase().startsWith("x-ezh-")).length, ezhNames: Object.keys(req.headers).filter((n) => n.startsWith("x-ezh-")), unknown: Object.keys(req.headers).filter((n) => n.startsWith("x-ezh-") && !["x-ezh-peer", "x-ezh-proxy", "x-ezh-xff"].includes(n)), other: req.headers["x-ezhnot"] }));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const get = async (headers: Record<string, string> = {}) => (await fetch(`http://127.0.0.1:${port}/`, { headers })).json() as Promise<{ proxy: string; peer: string; xff: string; rawXff?: string; count: number }>;

describe("installPeerStamp", () => {
  it("stamps the TCP peer address on every request", async () => {
    expect((await get()).peer).toBe("127.0.0.1");
  });
  it("records the forwarded-for header exactly as received, empty when absent", async () => {
    expect((await get()).xff).toBe("");
    expect((await get({ "x-forwarded-for": "100.101.102.103" })).xff).toBe("100.101.102.103");
  });
  it("client-supplied x-ezh-* headers are discarded, never trusted", async () => {
    const r = await get({ "x-ezh-peer": "100.101.102.103", "x-ezh-xff": "100.101.102.103" });
    expect(r.peer).toBe("127.0.0.1");
    expect(r.xff).toBe("");
  });
  it("leaves x-forwarded-for itself alone", async () => {
    expect((await get({ "x-forwarded-for": "1.2.3.4" })).rawXff).toBe("1.2.3.4");
  });
  it("S2: records which proxy headers the client request carried (empty when none), so 'no headers' can be told from 'headers without an address'", async () => {
    expect((await get()).proxy).toBe("");
    expect((await get({ "x-forwarded-host": "x" })).proxy).toBe("x-forwarded-host");
    expect((await get({ "x-forwarded-for": "" })).proxy).toBe("x-forwarded-for");
    expect((await get({ "x-forwarded-proto": "https", "tailscale-user-login": "a@b", forwarded: "for=1.2.3.4", "x-real-ip": "1.2.3.4" })).proxy.split(",").sort()).toEqual(["forwarded", "tailscale-user-login", "x-forwarded-proto", "x-real-ip"]);
  });
  it("S2: a client-supplied x-ezh-proxy is discarded", async () => {
    expect((await get({ "x-ezh-proxy": "" })).proxy).toBe("");
  });
  it("login plan E: EVERY client-supplied x-ezh-* header is removed (not only the three stamped names), in any letter case", async () => {
    const r = await (
      await fetch(`http://127.0.0.1:${port}/`, { headers: { "x-ezh-user": "local", "X-Ezh-Learner": "owner", "x-ezh-": "1", "x-ezhnot": "kept" } })
    ).json();
    expect(r.unknown).toEqual([]);
    // only the three stamps remain under that prefix, in the parsed headers; none of the client's in the raw list
    expect(r.ezhNames.sort()).toEqual(["x-ezh-peer", "x-ezh-proxy", "x-ezh-xff"]);
    expect(r.count).toBe(0);
    expect(r.other).toBe("kept");
  });
});
