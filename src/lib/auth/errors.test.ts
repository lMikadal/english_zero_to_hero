// The errors of the auth core (docs/plans/login-plan.md E): one class each, so callers test with instanceof.
import { describe, expect, it } from "vitest";
import { AuthBusyError, AuthStoreError, InvalidNameError, NameTakenError, NotSignedInError } from "./errors";

describe("auth errors", () => {
  it("NotSignedInError is one class, recognisable by instanceof and by name", () => {
    const e = new NotSignedInError();
    expect(e).toBeInstanceOf(Error);
    expect(e).toBeInstanceOf(NotSignedInError);
    expect(e.name).toBe("NotSignedInError");
  });
  it("NameTakenError tells the learner in Thai that the name exists (case and spaces ignored)", () => {
    expect(new NameTakenError().message).toBe("มีชื่อนี้แล้ว (ไม่สนตัวพิมพ์ใหญ่เล็กและช่องว่าง)");
  });
  it("every class has its own name", () => {
    const names = [new NotSignedInError(), new AuthBusyError(), new NameTakenError(), new InvalidNameError("x"), new AuthStoreError("read session", "23503")].map((e) => e.name);
    expect(new Set(names).size).toBe(5);
  });
  it("AuthStoreError keeps only a label and the Postgres code: no cause, no query parameters", () => {
    const e = new AuthStoreError("create session", "23503");
    expect(e.code).toBe("23503");
    expect(e.message).toBe("auth store: create session failed (23503)");
    expect(e.cause).toBeUndefined();
  });
});
