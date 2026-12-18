import { q, one } from "./db.js";
import { isPostgres } from "./config.js";
import { mainBelief, traditionFromWorldview } from "./policy.js";

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS users (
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
    gold_seal INTEGER NOT NULL DEFAULT 0,
    age_confirmed_at TEXT,
    pinned_post_id TEXT,
    stripe_customer_id TEXT,
    stripe_subscription_id TEXT,
    stripe_status TEXT,
    stripe_tier TEXT,
    stripe_current_period_end TEXT,
    stripe_event_created TEXT,
    comp_plan TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS email_tokens (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    purpose TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS follows (
    follower_id TEXT NOT NULL,
    followee_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (follower_id, followee_id)
  )`,
  `CREATE TABLE IF NOT EXISTS posts (
    id TEXT PRIMARY KEY,
    author_id TEXT NOT NULL,
    body TEXT NOT NULL,
    reply_to_id TEXT,
    root_id TEXT NOT NULL,
    topic_slug TEXT,
    quote_text TEXT,
    quote_citation TEXT,
    image_url TEXT,
    word_count INTEGER NOT NULL DEFAULT 0,
    listed INTEGER NOT NULL DEFAULT 1,
    removed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    edited_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS reactions (
    user_id TEXT NOT NULL,
    post_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, post_id, kind)
  )`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL,
    actor_id TEXT,
    post_id TEXT,
    title TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    href TEXT NOT NULL DEFAULT '',
    read_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS conversation_members (
    conversation_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    last_read_at TEXT,
    PRIMARY KEY (conversation_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS strikes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    source TEXT NOT NULL,
    offending_text TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL,
    resolved_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS appeals (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    strike_id TEXT,
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'received',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS safety_reports (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    source TEXT NOT NULL,
    offending_text TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS account_events (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    actor_id TEXT,
    type TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS posts_created ON posts (created_at)`,
  `CREATE INDEX IF NOT EXISTS posts_author ON posts (author_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS posts_root ON posts (root_id)`,
  `CREATE INDEX IF NOT EXISTS notifications_user ON notifications (user_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS messages_conversation ON messages (conversation_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS strikes_user ON strikes (user_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id)`,
  `CREATE TABLE IF NOT EXISTS photo_reviews (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    image_url TEXT NOT NULL,
    status TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    detail TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS photo_reviews_user ON photo_reviews (user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS boosts (
    user_id TEXT NOT NULL,
    post_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, post_id)
  )`,
  `CREATE INDEX IF NOT EXISTS boosts_post ON boosts (post_id)`,
  `CREATE INDEX IF NOT EXISTS boosts_user ON boosts (user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS stripe_events (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    received_at TEXT NOT NULL
  )`,
];

async function ensureColumn(table, column, definition) {
  try {
    await q(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  } catch (error) {
    const message = String(error?.message || error);
    if (/duplicate column|already exists/i.test(message)) return;
    throw error;
  }
}

export async function normalizeFaithTags() {
  const rows = await q("SELECT id, worldview FROM users WHERE worldview != ''");
  for (const row of rows) {
    const next = mainBelief(row.worldview);
    if (next === row.worldview) continue;
    await q(
      "UPDATE users SET worldview = ?, tradition = ? WHERE id = ?",
      [next, traditionFromWorldview(next), row.id],
    );
  }
}

const LIFETIME_PLANS = [
  { handle: "cheese4yooh", plan: "premium" },
];

// Discusr Admin. Email plus is_admin, never the Seal or gold_seal.
// comp_plan is read before Stripe fields, and webhooks do not write it.
const ADMIN_LIFETIME = {
  email: "michael.perry@theboaco.com",
  plan: "premium",
};

async function grantLifetimePlans() {
  for (const grant of LIFETIME_PLANS) {
    await q(
      `UPDATE users SET comp_plan = ?
       WHERE lower(handle) = ? AND COALESCE(lower(comp_plan), '') != ?`,
      [grant.plan, grant.handle, grant.plan],
    );
  }
  await q(
    `UPDATE users SET comp_plan = ?
     WHERE lower(email) = ? AND is_admin = 1 AND COALESCE(lower(comp_plan), '') != ?`,
    [ADMIN_LIFETIME.plan, ADMIN_LIFETIME.email, ADMIN_LIFETIME.plan],
  );
}

export async function migrate() {
  for (const statement of STATEMENTS) await q(statement);
  await ensureColumn("users", "gold_seal", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn("users", "age_confirmed_at", "TEXT");
  await ensureColumn("users", "pinned_post_id", "TEXT");
  await ensureColumn("posts", "edited_at", "TEXT");
  const existing = await one("SELECT version FROM schema_migrations WHERE version = 1");
  if (!existing) {
    await q("INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?)", [new Date().toISOString()]);
  }
  const ageColumn = await one("SELECT version FROM schema_migrations WHERE version = 2");
  if (!ageColumn) {
    await q("INSERT INTO schema_migrations (version, applied_at) VALUES (2, ?)", [new Date().toISOString()]);
  }
  const postActions = await one("SELECT version FROM schema_migrations WHERE version = 3");
  if (!postActions) {
    await q("INSERT INTO schema_migrations (version, applied_at) VALUES (3, ?)", [new Date().toISOString()]);
  }
  const binary = isPostgres() ? "BYTEA" : "BLOB";
  await q(`CREATE TABLE IF NOT EXISTS images (
    key TEXT PRIMARY KEY,
    content_type TEXT NOT NULL,
    data ${binary} NOT NULL,
    created_at TEXT NOT NULL
  )`);
  const images = await one("SELECT version FROM schema_migrations WHERE version = 4");
  if (!images) {
    await q("INSERT INTO schema_migrations (version, applied_at) VALUES (4, ?)", [new Date().toISOString()]);
  }
  await ensureColumn("users", "stripe_customer_id", "TEXT");
  await ensureColumn("users", "stripe_subscription_id", "TEXT");
  await ensureColumn("users", "stripe_status", "TEXT");
  await ensureColumn("users", "stripe_tier", "TEXT");
  await ensureColumn("users", "stripe_current_period_end", "TEXT");
  await ensureColumn("users", "stripe_event_created", "TEXT");
  await q("CREATE INDEX IF NOT EXISTS users_stripe_customer ON users (stripe_customer_id)");
  const billing = await one("SELECT version FROM schema_migrations WHERE version = 5");
  if (!billing) {
    await q("INSERT INTO schema_migrations (version, applied_at) VALUES (5, ?)", [new Date().toISOString()]);
  }
  await ensureColumn("users", "comp_plan", "TEXT");
  const compPlans = await one("SELECT version FROM schema_migrations WHERE version = 6");
  if (!compPlans) {
    await q("INSERT INTO schema_migrations (version, applied_at) VALUES (6, ?)", [new Date().toISOString()]);
  }
  await grantLifetimePlans();
  await normalizeFaithTags();
}
