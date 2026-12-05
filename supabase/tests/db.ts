// Test helper: an in-memory Postgres (PGlite) with the bits of Supabase the migration uses,
// then the real migration applied. See specs/02-database.md ("Tooling").
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const supabaseDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;

  create schema auth;
  create table auth.users (id uuid primary key, created_at timestamptz not null default now());
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;

  grant usage on schema public, auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;

let migrated: Promise<PGlite> | undefined;

/** Boots Postgres and applies all migrations once per test file. */
function migratedBase(): Promise<PGlite> {
  migrated ??= (async () => {
    const db = new PGlite();
    await db.exec(SUPABASE_STUB);
    const migrations = readdirSync(path.join(supabaseDir, "migrations")).filter((f) => f.endsWith(".sql")).sort();
    for (const file of migrations) {
      await db.exec(readFileSync(path.join(supabaseDir, "migrations", file), "utf8"));
    }
    return db;
  })();
  return migrated;
}

export function readSeed() {
  return readFileSync(path.join(supabaseDir, "seed.sql"), "utf8");
}

/** A fresh, migrated database (a clone of the base), with "today" pinned. */
export async function createTestDb({ today, seed = false }: { today: string; seed?: boolean }) {
  const db = await (await migratedBase()).clone();
  await setToday(db, today);
  if (seed) await db.exec(readSeed());
  return db;
}

export async function setToday(db: PGlite, today: string) {
  await db.query("select set_config('kiraya.today', $1, false)", [today]);
}

/** Runs `fn` as a Supabase API role (anon, or authenticated as `userId`), then switches back. */
export async function asRole<T>(db: PGlite, role: "anon" | "authenticated", userId: string | null, fn: () => Promise<T>) {
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userId ?? ""]);
  await db.exec(`set role ${role}`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', '', false)");
  }
}

export type TestDb = PGlite;
