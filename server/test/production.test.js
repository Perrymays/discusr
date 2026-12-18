import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

const dir = mkdtempSync(path.join(tmpdir(), "discusr-production-"));
if (!process.env.DATABASE_URL) process.env.DISCUSR_DB = path.join(dir, "production.db");
process.env.DISCUSR_DATA_DIR = dir;
process.env.NODE_ENV = "production";
process.env.SCRYPT_N = "1024";
process.env.ADMIN_EMAIL = "owner@example.com";
process.env.ADMIN_PASSWORD = "private-admin-pass";
delete process.env.MODERATION_API_KEY;
delete process.env.DISCUSR_SKIP_SEED;

const { migrate } = await import("../schema.js");
const { createApp } = await import("../app.js");
const { q, one, closeDb } = await import("../db.js");
const { hashPassword } = await import("../passwords.js");

async function listen(created) {
  const server = created.app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  return { server, base: "http://127.0.0.1:" + server.address().port };
}

function login(base, email, password) {
  return fetch(base + "/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
}

async function addUser(id, email, handle) {
  await q(
    "INSERT INTO users (id, email, handle, name, password_hash, color, initials, banner, created_at) VALUES (?, ?, ?, ?, ?, '#000', 'RU', 'x', ?)",
    [id, email, handle, handle, await hashPassword("real-user-pass"), new Date().toISOString()],
  );
}

async function addPost(id, author, replyTo, root) {
  await q(
    "INSERT INTO posts (id, author_id, body, reply_to_id, root_id, word_count, created_at) VALUES (?, ?, 'A real discussion point about the text.', ?, ?, 8, ?)",
    [id, author, replyTo, root, new Date().toISOString()],
  );
}

test("production boot removes demo accounts, keeps real content, and creates the private admin", async () => {
  await migrate();
  // Simulate the old production database, which was seeded with demo data.
  // config.isProd is fixed when the module loads, so seed in a development child process.
  const { execFileSync } = await import("node:child_process");
  const seedEnv = { ...process.env, NODE_ENV: "development" };
  execFileSync(process.execPath, ["--disable-warning=ExperimentalWarning", "server/seed.js"], { env: seedEnv, stdio: "pipe" });
  assert.ok(Number((await one("SELECT COUNT(*) AS n FROM users WHERE email LIKE '%@discusr.example'")).n) > 0);

  // Real accounts that interacted with demo content.
  await addUser("realuser00000001", "real1@example.com", "realone");
  await addUser("realuser00000002", "real2@example.com", "realtwo");
  await addPost("real-post-1", "realuser00000001", null, "real-post-1");
  await addPost("real-reply-demo", "realuser00000002", "p1", "p1");
  await addPost("real-reply-child", "realuser00000001", "real-reply-demo", "p1");
  await addPost("demo-reply-real", "david", "real-post-1", "real-post-1");
  await addPost("real-reply-under-demo-reply", "realuser00000002", "demo-reply-real", "real-post-1");
  await q("INSERT INTO follows (follower_id, followee_id, created_at) VALUES ('realuser00000001', 'elena', 'x'), ('realuser00000001', 'realuser00000002', 'x')");
  await q("INSERT INTO reactions (user_id, post_id, kind, created_at) VALUES ('realuser00000001', 'p1', 'like', 'x'), ('elena', 'real-post-1', 'like', 'x'), ('realuser00000002', 'real-post-1', 'like', 'x')");
  await q("INSERT INTO conversations (id, created_at) VALUES ('conv-real-demo', 'x'), ('conv-real-real', 'x')");
  await q("INSERT INTO conversation_members (conversation_id, user_id) VALUES ('conv-real-demo', 'realuser00000001'), ('conv-real-demo', 'maya'), ('conv-real-real', 'realuser00000001'), ('conv-real-real', 'realuser00000002')");
  await q("INSERT INTO messages (id, conversation_id, sender_id, body, created_at) VALUES ('msg-1', 'conv-real-demo', 'realuser00000001', 'hi', 'x'), ('msg-2', 'conv-real-real', 'realuser00000002', 'hello', 'x')");
  await q("INSERT INTO notifications (id, user_id, type, actor_id, post_id, created_at) VALUES ('n-real', 'realuser00000001', 'follow', 'elena', NULL, 'x')");
  await q("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES ('sess-demo', 'elena', '2999', 'x')");

  const created = await createApp();
  const { server, base } = await listen(created);
  try {
    const demoUsers = await one("SELECT COUNT(*) AS n FROM users WHERE LOWER(email) LIKE '%@discusr.example'");
    assert.equal(Number(demoUsers.n), 0);
    assert.equal(await one("SELECT id FROM users WHERE id = 'ops'"), null);
    assert.equal(Number((await one("SELECT COUNT(*) AS n FROM posts WHERE author_id NOT IN ('realuser00000001', 'realuser00000002')")).n), 0);

    const promoted = await one("SELECT * FROM posts WHERE id = 'real-reply-demo'");
    assert.equal(promoted.reply_to_id, null);
    assert.equal(promoted.root_id, "real-reply-demo");
    const child = await one("SELECT * FROM posts WHERE id = 'real-reply-child'");
    assert.equal(child.reply_to_id, "real-reply-demo");
    assert.equal(child.root_id, "real-reply-demo");
    const under = await one("SELECT * FROM posts WHERE id = 'real-reply-under-demo-reply'");
    assert.equal(under.reply_to_id, "real-post-1");
    assert.equal(under.root_id, "real-post-1");
    assert.ok(await one("SELECT id FROM posts WHERE id = 'real-post-1'"));

    assert.equal(Number((await one("SELECT COUNT(*) AS n FROM follows")).n), 1);
    assert.equal(Number((await one("SELECT COUNT(*) AS n FROM reactions")).n), 1);
    assert.equal(await one("SELECT id FROM conversations WHERE id = 'conv-real-demo'"), null);
    assert.equal(Number((await one("SELECT COUNT(*) AS n FROM messages WHERE conversation_id = 'conv-real-demo'")).n), 0);
    assert.ok(await one("SELECT id FROM messages WHERE id = 'msg-2'"));
    assert.equal(await one("SELECT token_hash FROM sessions WHERE token_hash = 'sess-demo'"), null);
    assert.equal(Number((await one("SELECT COUNT(*) AS n FROM strikes")).n), 0);
    assert.equal((await one("SELECT actor_id FROM notifications WHERE id = 'n-real'")).actor_id, null);

    for (const table of ["posts", "reactions", "notifications", "messages", "conversation_members", "sessions", "strikes", "appeals", "account_events", "email_tokens"]) {
      const col = { reactions: "user_id", notifications: "user_id", messages: "sender_id", conversation_members: "user_id", sessions: "user_id" }[table];
      if (table === "posts") continue;
      if (!col) continue;
      const orphans = await one("SELECT COUNT(*) AS n FROM " + table + " WHERE " + col + " NOT IN (SELECT id FROM users)");
      assert.equal(Number(orphans.n), 0, table + " has orphans");
    }

    for (const [email, password] of [["elenavoss@discusr.example", "discusr-demo"], ["ops@discusr.example", "discusr-demo"]]) {
      assert.equal((await login(base, email, password)).status, 401, email);
    }
    assert.equal((await login(base, "owner@example.com", "wrong-password")).status, 401);
    const admin = await login(base, "Owner@Example.com", "private-admin-pass");
    assert.equal(admin.status, 200);
    const cookie = admin.headers.getSetCookie()[0].split(";")[0];
    const body = await admin.json();
    assert.equal(body.user.isAdmin, true);
    assert.equal(body.user.handle, "discusr");
    assert.equal(body.user.name, "Discusr Admin");
    assert.equal(body.user.sealGold, true);
    assert.equal(body.user.seal, false);
    assert.equal(body.user.plan.characters, 140);
    assert.equal(body.user.plan.complimentary, false);
    assert.equal((await one("SELECT comp_plan AS n FROM users WHERE email = 'owner@example.com'")).n, null);
    assert.equal(body.user.photo, "/seal-gold.png");
    assert.equal((await one("SELECT age_confirmed_at AS n FROM users WHERE email = 'owner@example.com'")).n, null);
    assert.equal((await one("SELECT age_confirmed_at AS n FROM users WHERE email = 'real1@example.com'")).n, null);
    assert.equal((await fetch(base + "/api/admin/overview", { headers: { cookie } })).status, 200);
    const boot = await (await fetch(base + "/api/bootstrap")).json();
    const visible = boot.users.find((user) => user.handle === "discusr");
    assert.ok(visible);
    assert.equal(visible.sealGold, true);
    assert.equal(visible.listed, false);
    assert.equal(visible.photo, "/seal-gold.png");
    assert.equal(visible.email, undefined);
    const search = await (await fetch(base + "/api/search?q=discusr")).json();
    assert.equal(search.users.some((user) => user.handle === "discusr"), false);
    const kept = await fetch(base + "/api/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify({ name: "Discusr Admin" }),
    });
    assert.equal(kept.status, 200);
    assert.equal((await kept.json()).user.name, "Discusr Admin");
    const stolen = await fetch(base + "/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Moderator",
        handle: "plainuser",
        email: "plain@example.com",
        password: "correct-horse",
        worldview: "Christianity",
        ageConfirmed: true,
      }),
    });
    assert.equal(stolen.status, 400);
    assert.equal(boot.posts.some((post) => post.id === "p1"), false);

    const real = await login(base, "real1@example.com", "real-user-pass");
    assert.equal(real.status, 200);
    const realCookie = real.headers.getSetCookie()[0].split(";")[0];
    assert.equal((await fetch(base + "/api/admin/overview", { headers: { cookie: realCookie } })).status, 403);

    const row = await one("SELECT password_hash FROM users WHERE email = 'owner@example.com'");
    assert.ok(row.password_hash.startsWith("scrypt$"));
    assert.equal(row.password_hash.includes("private-admin-pass"), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await created.close();
  }
});

test("a second production boot is a no-op for demo cleanup and keeps the admin", async () => {
  const before = await one("SELECT id, password_hash FROM users WHERE email = 'owner@example.com'");
  await q("UPDATE users SET avatar_url = '/uploads/avatar/custom.png' WHERE id = ?", [before.id]);
  await q("UPDATE users SET gold_seal = 1 WHERE email = 'real1@example.com'");
  const counts = async () => Number((await one("SELECT COUNT(*) AS n FROM users")).n);
  const usersBefore = await counts();
  const created = await createApp();
  const { server, base } = await listen(created);
  try {
    assert.equal(await counts(), usersBefore);
    const admin = await one("SELECT id, avatar_url, name, gold_seal FROM users WHERE email = 'owner@example.com'");
    assert.equal(admin.id, before.id);
    assert.equal(admin.avatar_url, "/uploads/avatar/custom.png");
    assert.equal(admin.name, "Discusr Admin");
    assert.equal(Number(admin.gold_seal), 1);
    assert.equal(Number((await one("SELECT gold_seal AS n FROM users WHERE email = 'real1@example.com'")).n), 0);
    assert.equal((await login(base, "owner@example.com", "private-admin-pass")).status, 200);
    assert.equal(Number((await one("SELECT COUNT(*) AS n FROM users WHERE is_admin = 1")).n), 1);
    assert.equal(Number((await one("SELECT COUNT(*) AS n FROM users WHERE gold_seal = 1")).n), 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await created.close();
    await closeDb();
  }
});
