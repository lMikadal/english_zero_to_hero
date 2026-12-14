// Accounts and sign-in (docs/plans/login-plan.md B). The `user` table started out shaped like Better Auth's core schema;
// the app signs in with its own code instead (plan A), so email is optional and the login columns are ours.
// Only src/lib/auth/**, src/db/queries/auth.ts and scripts/users.ts may import userPassword (eslint.config.mjs).
import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    // kept for the existing row (local@local.invalid); learners added later have none
    email: text("email").unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    // the name shown (NFC, trimmed, one space between words); NULL = cannot sign in yet (src/lib/auth/name.ts)
    loginName: text("login_name"),
    // the name compared at sign-in (NFKC, case-folded, spaces collapsed): two names with the same key cannot exist
    loginKey: text("login_key").unique(),
    // the one owner (AI spend of the household, cannot be removed); set by `make prod-user-owner`
    isOwner: boolean("is_owner").notNull().default(false),
  },
  (t) => [
    uniqueIndex("user_email_lower_uidx").on(sql`lower(${t.email})`),
    uniqueIndex("user_one_owner").on(t.isOwner).where(sql`${t.isOwner}`),
    check("user_login_name_and_key", sql`(${t.loginName} IS NULL) = (${t.loginKey} IS NULL)`),
  ],
);

// One row per learner who has a password. Kept out of `user` so that only the auth module can read hashes (ESLint).
export const userPassword = pgTable(
  "user_password",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    // scrypt$<log2 N>$<r>$<p>$<salt b64>$<hash b64> (src/lib/auth/password.ts)
    hash: text("hash").notNull(),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull(),
  },
  (t) => [check("user_password_hash_versioned", sql`${t.hash} LIKE 'scrypt$%'`)],
);

// One row per signed-in device. The token lives only in the device's cookie; the id here is its SHA-256 (hex), so a copy
// of the database (a backup) cannot be used to sign in.
export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    // the last renewal (at most once a day, src/lib/auth/session.ts); expires_at = last_seen_at + 365 days
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    index("sessions_user_id_idx").on(t.userId),
    // a raw token can never be stored by mistake: only a sha256 hex fits
    check("sessions_id_is_sha256_hex", sql`${t.id} ~ '^[0-9a-f]{64}$'`),
  ],
);
