// @vitest-environment node
import { describe, expect, it } from "vitest";
import { serviceWorkerEnabled } from "./switch";

describe("serviceWorkerEnabled (the kill switch, env SERVICE_WORKER)", () => {
  it("is on when unset, empty or 'on'", () => {
    expect(serviceWorkerEnabled({})).toBe(true);
    expect(serviceWorkerEnabled({ SERVICE_WORKER: "" })).toBe(true);
    expect(serviceWorkerEnabled({ SERVICE_WORKER: " on " })).toBe(true);
    expect(serviceWorkerEnabled({ SERVICE_WORKER: "ON" })).toBe(true);
  });

  it("is off for 'off' and, on the safe side, for any other value (a typo turns the worker off, never on)", () => {
    for (const v of ["off", "OFF", "0", "false", "no", "of"]) expect(serviceWorkerEnabled({ SERVICE_WORKER: v }), v).toBe(false);
  });
});
