import { randomBytes } from "node:crypto";
import { writeSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { Pool } from "pg";

const adminEnv = "KAIRO_TEST_PG_ADMIN_URL";
const adminDatabase = "kairo_test_admin";
const adminUser = "kairo_test";
const migrationFolder = new URL("../../migrations/", import.meta.url);

export function readIsolatedTestAdmin(value: string): URL {
  // Do not feed any generic app URL, service file, TLS endpoint or URL options
  // into these destructive tests. Errors deliberately never echo credentials.
  let url: URL;
  try { url = new URL(value); }
  catch { throw new Error(`${adminEnv} must be a dedicated loopback PostgreSQL URL`); }
  if (!["postgresql:", "postgres:"].includes(url.protocol)
      || url.hostname !== "127.0.0.1" || !url.port
      || url.pathname !== "/" + adminDatabase || url.username !== adminUser
      || !url.password || url.search || url.hash) {
    throw new Error(`${adminEnv} must use kairo_test@127.0.0.1:<port>/kairo_test_admin with a password and no URL options`);
  }
  return url;
}

export function isolatedTestPostgres(value = process.env.KAIRO_TEST_PG_ADMIN_URL) {
  const adminUrl = value ? readIsolatedTestAdmin(value) : undefined;
  const database = "kairo_test_" + randomBytes(12).toString("hex");
  const suiteUrl = adminUrl && new URL(adminUrl);
  if (suiteUrl) suiteUrl.pathname = "/" + database;

  // Vitest collects skipped suites too; no connection is opened at collection.
  const pool = new Pool({ connectionString: suiteUrl?.href, connectionTimeoutMillis: 5000 });
  const adminPool = adminUrl && new Pool({ connectionString: adminUrl.href, connectionTimeoutMillis: 5000 });
  let created = false;

  async function setup() {
    if (!adminPool) throw new Error(`${adminEnv} is required for this suite`);
    const identity = await adminPool.query<{ db: string; role: string }>(
      "select current_database() as db, current_user as role",
    );
    if (identity.rows[0]?.db !== adminDatabase || identity.rows[0]?.role !== adminUser) {
      throw new Error("PostgreSQL integration connection is not the dedicated test administrator");
    }
    await adminPool.query(`create database "${database}" template template0`);
    created = true;

    const available = await pool.query<{ name: string }>("select name from pg_available_extensions where name = 'vector'");
    const canUseVector = available.rows.length !== 0;
    if (!canUseVector && process.env.KAIRO_TEST_PG_REQUIRE_VECTOR === "1") {
      throw new Error("Migration 0044 requires pgvector on the disposable PostgreSQL test server");
    }
    const migrations = (await readdir(migrationFolder)).filter(file => /^\d{4}_.*\.sql$/.test(file)).sort();
    if (!migrations.some(file => file.startsWith("0044_"))) throw new Error("Expected migration 0044 is missing");
    for (const migration of migrations) {
      if (!canUseVector && migration.startsWith("0044_")) {
        // Vitest can hide console output from suite-level hooks; report the skip on the real stderr.
        writeSync(2, "[PostgreSQL test] SKIP migration 0044 (optional pgvector extension unavailable); repository tests still run.\n");
        continue;
      }
      try {
        await pool.query(await readFile(new URL(migration, migrationFolder), "utf8"));
      } catch (error) {
        throw new Error(`Could not apply test migration ${migration}`, { cause: error });
      }
    }
  }

  async function cleanup() {
    try {
      await pool.end();
      // Never drop existing databases even if creation failed.
      if (created) await adminPool?.query(`drop database "${database}"`);
    } finally { await adminPool?.end(); }
  }

  return { pool, setup, cleanup };
}
