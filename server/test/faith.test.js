import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

const dir = mkdtempSync(path.join(tmpdir(), "discusr-faith-"));
process.env.DISCUSR_DB = path.join(dir, "faith.db");
process.env.DISCUSR_DATA_DIR = dir;
process.env.NODE_ENV = "test";
delete process.env.DATABASE_URL;
delete process.env.ADMIN_EMAIL;

const { mainBelief, permissionsFor } = await import("../policy.js");
const { migrate, normalizeFaithTags } = await import("../schema.js");
const { q, one, closeDb } = await import("../db.js");

test("subgroup faith tags collapse to the main belief", () => {
  assert.equal(mainBelief("Islam · Sunni"), "Islam");
  assert.equal(mainBelief("Christianity · Anglican"), "Christianity");
  assert.equal(mainBelief("Judaism · Orthodox"), "Judaism");
  assert.equal(mainBelief("Hinduism · Vedanta"), "Hinduism");
  assert.equal(mainBelief("Buddhism · Zen"), "Buddhism");
  assert.equal(mainBelief("Comparative religion"), "Other");
  assert.equal(mainBelief("Not a belief"), "Other");
  assert.equal(mainBelief("Taoism"), "Taoism");
  assert.equal(mainBelief(""), "");
});

test("startup rewrites stored subgroup faith tags", async () => {
  await migrate();
  await q(
    "INSERT INTO users (id, email, handle, name, password_hash, color, initials, banner, created_at, worldview, tradition) VALUES (?, ?, ?, ?, 'x', '#000', 'AB', 'x', ?, ?, ?)",
    ["faith-user", "faith@example.com", "faithuser", "Faith User", new Date().toISOString(), "Islam · Sunni", "islam"],
  );
  await q(
    "INSERT INTO users (id, email, handle, name, password_hash, color, initials, banner, created_at, worldview, tradition) VALUES (?, ?, ?, ?, 'x', '#000', 'CD', 'x', ?, ?, ?)",
    ["faith-other", "other@example.com", "faithother", "Other User", new Date().toISOString(), "Comparative religion", "comparative"],
  );
  await normalizeFaithTags();
  assert.equal((await one("SELECT worldview, tradition FROM users WHERE id = 'faith-user'")).worldview, "Islam");
  assert.equal((await one("SELECT tradition FROM users WHERE id = 'faith-user'")).tradition, "islam");
  assert.equal((await one("SELECT worldview, tradition FROM users WHERE id = 'faith-other'")).worldview, "Other");
  assert.equal((await one("SELECT tradition FROM users WHERE id = 'faith-other'")).tradition, "other");
  await closeDb();

  const previousEnv = process.env.NODE_ENV;
  const previousFlag = process.env.REQUIRE_EMAIL_VERIFICATION;
  const previousKey = process.env.RESEND_API_KEY;
  process.env.NODE_ENV = "production";
  delete process.env.REQUIRE_EMAIL_VERIFICATION;
  delete process.env.RESEND_API_KEY;
  assert.equal(permissionsFor({ status: "active", email_verified_at: null, is_admin: 0 }).canPost, true);
  process.env.RESEND_API_KEY = "re_test";
  assert.equal(permissionsFor({ status: "active", email_verified_at: null, is_admin: 1 }).canPost, true);
  assert.equal(permissionsFor({ status: "active", email_verified_at: null, is_admin: 0 }).canPost, false);
  process.env.NODE_ENV = previousEnv;
  if (previousFlag == null) delete process.env.REQUIRE_EMAIL_VERIFICATION;
  else process.env.REQUIRE_EMAIL_VERIFICATION = previousFlag;
  if (previousKey == null) delete process.env.RESEND_API_KEY;
  else process.env.RESEND_API_KEY = previousKey;
});
