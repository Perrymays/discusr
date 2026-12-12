import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const dir = mkdtempSync(path.join(tmpdir(), "discusr-age-"));
const dbFile = path.join(dir, "old.db");
process.env.DISCUSR_DB = dbFile;
process.env.DISCUSR_DATA_DIR = dir;
process.env.DISCUSR_SKIP_SEED = "1";
process.env.NODE_ENV = "test";
delete process.env.DATABASE_URL;
delete process.env.ADMIN_EMAIL;
delete process.env.ADMIN_PASSWORD;

const legacy = new DatabaseSync(dbFile);
legacy.exec(`
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    handle TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    bio TEXT NOT NULL DEFAULT '',
    location TEXT NOT NULL DEFAULT '',
    website TEXT NOT NULL DEFAULT '',
    worldview TEXT NOT NULL DEFAULT '',
    tradition TEXT NOT NULL DEFAULT '',
    show_faith_tag INTEGER NOT NULL DEFAULT 1,
    color TEXT NOT NULL,
    initials TEXT NOT NULL,
    banner TEXT NOT NULL,
    avatar_url TEXT,
    banner_url TEXT,
    created_at TEXT NOT NULL,
    email_verified_at TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    status_note TEXT NOT NULL DEFAULT '',
    is_admin INTEGER NOT NULL DEFAULT 0,
    listed INTEGER NOT NULL DEFAULT 1,
    gold_seal INTEGER NOT NULL DEFAULT 0
  )
`);
legacy.prepare(
  `INSERT INTO users (id, email, handle, name, password_hash, color, initials, banner, created_at, status, is_admin)
   VALUES ('legacy-1', 'legacy@example.com', 'legacy', 'Legacy User', 'x', '#000', 'LU', 'x', '2020-01-01T00:00:00.000Z', 'active', 0)`,
).run();
legacy.close();

const { migrate } = await import("../schema.js");
const { one, closeDb } = await import("../db.js");

test("an existing database gains age_confirmed_at without locking out current accounts", async () => {
  await migrate();
  await migrate();
  const row = await one("SELECT email, status, is_admin, age_confirmed_at FROM users WHERE id = 'legacy-1'");
  assert.equal(row.email, "legacy@example.com");
  assert.equal(row.status, "active");
  assert.equal(Number(row.is_admin), 0);
  assert.equal(row.age_confirmed_at, null);
  const version = await one("SELECT version FROM schema_migrations WHERE version = 2");
  assert.equal(Number(version.version), 2);
  await closeDb();
});
