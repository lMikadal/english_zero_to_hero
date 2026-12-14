// The errors of the auth core (docs/plans/login-plan.md E). One class each, tested with instanceof. No message ever carries
// a password, a token, a hash or a query parameter.

/** No valid session cookie: pages redirect to /login, API routes answer 401 (PR 4). */
export class NotSignedInError extends Error {
  override name = "NotSignedInError";
  constructor() {
    super("not signed in");
  }
}

/** The scrypt queue is full (1 running + 8 waiting): the route answers 503 with Retry-After. */
export class AuthBusyError extends Error {
  override name = "AuthBusyError";
  readonly retryAfterSec = 2;
  constructor() {
    super("sign-in is busy, try again in a moment");
  }
}

/** A name that cannot be a login name (empty, too long, control characters). The message is Thai and never repeats the name. */
export class InvalidNameError extends Error {
  override name = "InvalidNameError";
}

/** Another learner already has a name with the same login key. */
export class NameTakenError extends Error {
  override name = "NameTakenError";
  constructor() {
    super("มีชื่อนี้แล้ว (ไม่สนตัวพิมพ์ใหญ่เล็กและช่องว่าง)");
  }
}

/** A new password longer than the cap (src/lib/auth/password.ts). Never repeats the password. */
export class PasswordTooLongError extends Error {
  override name = "PasswordTooLongError";
  constructor(max: number) {
    super(`รหัสผ่านยาวเกิน ${max} ตัวอักษร`);
  }
}

/** A session was asked for a learner who has no password (or does not exist): refused, no row written. */
export class NoPasswordError extends Error {
  override name = "NoPasswordError";
  constructor() {
    super("no session for a learner without a password");
  }
}

/**
 * A database error inside the auth store, stripped to a label and the Postgres error code. Drizzle's own error repeats the
 * query parameters (a session id, a password hash), so it is never kept as `cause` or logged.
 */
export class AuthStoreError extends Error {
  override name = "AuthStoreError";
  constructor(
    label: string,
    readonly code: string | undefined,
  ) {
    super(`auth store: ${label} failed (${code ?? "unknown"})`);
  }
}

/** Another learner is already the owner (the unique index user_one_owner): user-owner refuses, nothing written. */
export class OwnerTakenError extends Error {
  override name = "OwnerTakenError";
  constructor() {
    super("มีเจ้าของอีกคนอยู่แล้ว บัญชีเจ้าของมีได้คนเดียว ไม่มีอะไรเปลี่ยน (another learner is already the owner) ส่งข้อความนี้ให้ผู้ช่วย");
  }
}

/** user-add before the owner has an account (docs/plans/login-plan.md B.3): refused before any question, nothing written. */
export class NoOwnerError extends Error {
  override name = "NoOwnerError";
  constructor() {
    super("ยังไม่มีบัญชีเจ้าของ ตั้งบัญชีของคุณก่อนด้วย make prod-user-owner (dev: make user-owner) แล้วจึงเพิ่มผู้เรียน ไม่มีอะไรเปลี่ยน (no owner yet)");
  }
}

/** user-remove refused (the owner, the last account, no such learner, a table that would block or keep rows): nothing deleted. */
export class CannotRemoveError extends Error {
  override name = "CannotRemoveError";
}
