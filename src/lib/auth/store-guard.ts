// Every call into the auth store goes through guard(): a database error becomes an AuthStoreError with a label and the
// Postgres code only. Drizzle's error message lists the query parameters (session ids, password hashes), so the original
// is dropped here and never reaches a log line.
import { AuthStoreError } from "./errors";

export function pgCode(e: unknown): string | undefined {
  const err = e as { code?: unknown; cause?: { code?: unknown } };
  const code = err?.cause?.code ?? err?.code;
  return typeof code === "string" ? code : undefined;
}

export async function guard<T>(label: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    throw new AuthStoreError(label, pgCode(e));
  }
}
