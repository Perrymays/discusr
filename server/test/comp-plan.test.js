import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { characterLimit, presentPlan } from "../../src/plans.js";

const dir = mkdtempSync(path.join(tmpdir(), "discusr-comp-"));
const dbFile = path.join(dir, "old.db");
process.env.DISCUSR_DB = dbFile;
process.env.DISCUSR_DATA_DIR = dir;
process.env.DISCUSR_SKIP_SEED = "1";
process.env.NODE_ENV = "test";
delete process.env.DATABASE_URL;
delete process.env.ADMIN_EMAIL;
delete process.env.ADMIN_PASSWORD;
delete process.env.STRIPE_SECRET_KEY;

test("complimentary premium is the plan even with no Stripe customer", () => {
  const plan = presentPlan({
    comp_plan: "Premium",
    stripe_customer_id: null,
    stripe_subscription_id: null,
    stripe_status: null,
    stripe_tier: null,
    stripe_current_period_end: null,
    gold_seal: 0,
    is_admin: 0,
  });
  assert.equal(plan.id, "premium");
  assert.equal(plan.name, "Premium");
  assert.equal(plan.characters, 20_000);
  assert.equal(plan.status, "lifetime");
  assert.equal(plan.complimentary, true);
  assert.equal(plan.lifetime, true);
  assert.equal(plan.subscriber, false);
  assert.equal(plan.currentPeriodEnd, null);
  assert.equal(characterLimit(null, null, "premium"), 20_000);
  assert.equal(characterLimit(null, null, null), 140);
  assert.equal(characterLimit("plus", "active", null), 500);
  assert.equal(characterLimit("pro", "active", null), 10_000);
  assert.equal(characterLimit("premium", "active", null), 20_000);
  assert.equal(characterLimit("premium", "canceled", null), 140);
  assert.equal(characterLimit("pro", "past_due", null), 140);
  assert.equal(characterLimit("plus", "canceled", "premium"), 20_000);
  assert.equal(characterLimit("plus", "past_due", "premium"), 20_000);
  assert.equal(characterLimit("plus", "active", "premium"), 20_000);
  assert.equal(characterLimit("plus", "active", "seal"), 500);
  assert.equal(characterLimit("plus", "active", "gold_seal"), 500);
  const stripeOnly = presentPlan({
    comp_plan: "gold_seal",
    stripe_tier: "plus",
    stripe_status: "active",
    stripe_customer_id: "cus_plain",
  });
  assert.equal(stripeOnly.id, "plus");
  assert.equal(stripeOnly.characters, 500);
  assert.equal(stripeOnly.complimentary, false);
  assert.equal(stripeOnly.subscriber, true);
});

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
  `INSERT INTO users (id, email, handle, name, password_hash, color, initials, banner, created_at, status, is_admin, gold_seal)
   VALUES (?, ?, ?, ?, 'x', '#000', 'CH', 'x', '2020-01-01T00:00:00.000Z', 'active', ?, ?)`,
).run("cheese-1", "cheese@example.com", "Cheese4YoOh", "Cheese", 0, 0);
legacy.prepare(
  `INSERT INTO users (id, email, handle, name, password_hash, color, initials, banner, created_at, status, is_admin, gold_seal)
   VALUES (?, ?, ?, ?, 'x', '#000', 'DA', 'x', '2020-01-01T00:00:00.000Z', 'active', ?, ?)`,
).run("admin-1", "admin@example.com", "discusr", "Discusr Admin", 1, 1);
legacy.prepare(
  `INSERT INTO users (id, email, handle, name, password_hash, color, initials, banner, created_at, status, is_admin, gold_seal)
   VALUES (?, ?, ?, ?, 'x', '#000', 'OP', 'x', '2020-01-01T00:00:00.000Z', 'active', ?, ?)`,
).run("other-1", "other@example.com", "otherperson", "Other Person", 0, 0);
legacy.prepare(
  `INSERT INTO users (id, email, handle, name, password_hash, color, initials, banner, created_at, status, is_admin, gold_seal)
   VALUES (?, ?, ?, ?, 'x', '#000', 'MP', 'x', '2020-01-01T00:00:00.000Z', 'active', ?, ?)`,
).run("owner-1", "Michael.Perry@theboaco.com", "siteowner", "Site Owner", 1, 1);
legacy.prepare(
  `INSERT INTO users (id, email, handle, name, password_hash, color, initials, banner, created_at, status, is_admin, gold_seal)
   VALUES (?, ?, ?, ?, 'x', '#000', 'NA', 'x', '2020-01-01T00:00:00.000Z', 'active', ?, ?)`,
).run("notadmin-1", "michael.perry@theboaco.com.invalid", "nottheadmin", "Michael Perry", 0, 0);
legacy.close();

const { migrate } = await import("../schema.js");
const { one, q, closeDb } = await import("../db.js");

test("startup migration grants @cheese4yooh lifetime premium and leaves the seal alone", async () => {
  await migrate();
  await migrate();
  const cheese = await one("SELECT handle, email, comp_plan, gold_seal, is_admin, status, name FROM users WHERE id = 'cheese-1'");
  assert.equal(cheese.handle, "Cheese4YoOh");
  assert.equal(cheese.email, "cheese@example.com");
  assert.equal(cheese.name, "Cheese");
  assert.equal(cheese.comp_plan, "premium");
  assert.equal(Number(cheese.gold_seal), 0);
  assert.equal(Number(cheese.is_admin), 0);
  assert.equal(cheese.status, "active");
  const admin = await one("SELECT handle, comp_plan, gold_seal, is_admin FROM users WHERE id = 'admin-1'");
  assert.equal(admin.handle, "discusr");
  assert.equal(admin.comp_plan, null);
  assert.equal(Number(admin.gold_seal), 1);
  assert.equal(Number(admin.is_admin), 1);
  const owner = await one("SELECT email, handle, name, comp_plan, gold_seal, is_admin FROM users WHERE id = 'owner-1'");
  assert.equal(owner.email, "Michael.Perry@theboaco.com");
  assert.equal(owner.handle, "siteowner");
  assert.equal(owner.name, "Site Owner");
  assert.equal(owner.comp_plan, "premium");
  assert.equal(Number(owner.gold_seal), 1);
  assert.equal(Number(owner.is_admin), 1);
  assert.equal((await one("SELECT comp_plan FROM users WHERE id = 'notadmin-1'")).comp_plan, null);
  const other = await one("SELECT comp_plan, gold_seal, is_admin FROM users WHERE id = 'other-1'");
  assert.equal(other.comp_plan, null);
  assert.equal(Number(other.gold_seal), 0);
  assert.equal(Number(other.is_admin), 0);
  assert.equal(Number((await one("SELECT version FROM schema_migrations WHERE version = 6")).version), 6);

  await q("UPDATE users SET comp_plan = NULL WHERE id = 'cheese-1'");
  await migrate();
  const grantedAgain = await one("SELECT comp_plan, gold_seal, is_admin, handle FROM users WHERE id = 'cheese-1'");
  assert.equal(grantedAgain.comp_plan, "premium");
  assert.equal(Number(grantedAgain.gold_seal), 0);
  assert.equal(Number(grantedAgain.is_admin), 0);
  assert.equal(grantedAgain.handle, "Cheese4YoOh");
  assert.equal(Number((await one("SELECT gold_seal AS n FROM users WHERE id = 'admin-1'")).n), 1);
  assert.equal((await one("SELECT comp_plan FROM users WHERE id = 'other-1'")).comp_plan, null);
  assert.equal((await one("SELECT comp_plan FROM users WHERE id = 'notadmin-1'")).comp_plan, null);
  const ownerAgain = await one("SELECT comp_plan, gold_seal, is_admin, handle, name FROM users WHERE id = 'owner-1'");
  assert.equal(ownerAgain.comp_plan, "premium");
  assert.equal(Number(ownerAgain.gold_seal), 1);
  assert.equal(Number(ownerAgain.is_admin), 1);
  assert.equal(ownerAgain.handle, "siteowner");
  assert.equal(ownerAgain.name, "Site Owner");

  await q("UPDATE users SET comp_plan = NULL WHERE id = 'owner-1'");
  await migrate();
  const ownerRestored = await one("SELECT comp_plan, gold_seal, is_admin FROM users WHERE id = 'owner-1'");
  assert.equal(ownerRestored.comp_plan, "premium");
  assert.equal(Number(ownerRestored.gold_seal), 1);
  assert.equal(Number(ownerRestored.is_admin), 1);

  await q("UPDATE users SET is_admin = 0, comp_plan = NULL WHERE id = 'owner-1'");
  await migrate();
  const ownerDemoted = await one("SELECT comp_plan, gold_seal, is_admin FROM users WHERE id = 'owner-1'");
  assert.equal(ownerDemoted.comp_plan, null);
  assert.equal(Number(ownerDemoted.gold_seal), 1);
  assert.equal(Number(ownerDemoted.is_admin), 0);

  await q("UPDATE users SET is_admin = 1 WHERE id = 'owner-1'");
  await migrate();
  const ownerReinstated = await one("SELECT comp_plan, gold_seal, is_admin, email FROM users WHERE id = 'owner-1'");
  assert.equal(ownerReinstated.email, "Michael.Perry@theboaco.com");
  assert.equal(ownerReinstated.comp_plan, "premium");
  assert.equal(Number(ownerReinstated.gold_seal), 1);
  assert.equal(Number(ownerReinstated.is_admin), 1);
  assert.equal((await one("SELECT comp_plan FROM users WHERE id = 'admin-1'")).comp_plan, null);
  assert.equal(Number((await one("SELECT gold_seal AS n FROM users WHERE id = 'admin-1'")).n), 1);

  const plan = presentPlan(await one("SELECT * FROM users WHERE id = 'cheese-1'"));
  assert.equal(plan.id, "premium");
  assert.equal(plan.characters, 20_000);
  assert.equal(plan.complimentary, true);
  assert.equal(plan.subscriber, false);
  const ownerPlan = presentPlan(await one("SELECT * FROM users WHERE id = 'owner-1'"));
  assert.equal(ownerPlan.id, "premium");
  assert.equal(ownerPlan.characters, 20_000);
  assert.equal(ownerPlan.complimentary, true);
  assert.equal(ownerPlan.lifetime, true);
  assert.equal(ownerPlan.subscriber, false);
  const lookalikePlan = presentPlan(await one("SELECT * FROM users WHERE id = 'admin-1'"));
  assert.equal(lookalikePlan.id, "free");
  assert.equal(lookalikePlan.characters, 140);
  assert.equal(lookalikePlan.complimentary, false);
  await closeDb();
});
