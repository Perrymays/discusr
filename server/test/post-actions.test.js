import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";

const dir = mkdtempSync(path.join(tmpdir(), "discusr-actions-"));
process.env.DISCUSR_DB = path.join(dir, "actions.db");
process.env.DISCUSR_DATA_DIR = dir;
process.env.DISCUSR_SKIP_SEED = "1";
process.env.NODE_ENV = "test";
process.env.SCRYPT_N = "1024";
process.env.VIOLENCE_POLICY = "block";
delete process.env.DATABASE_URL;
delete process.env.MODERATION_API_KEY;
delete process.env.ADMIN_EMAIL;
delete process.env.ADMIN_PASSWORD;

const { createApp } = await import("../app.js");
const { one } = await import("../db.js");

let server;
let base;
let closeApp;

function client() {
  let cookie = "";
  return {
    async fetch(pathname, { method = "GET", body } = {}) {
      const response = await fetch(`${base}${pathname}`, {
        method,
        headers: {
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
          ...(cookie ? { cookie } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const cookies = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
      for (const entry of cookies) {
        const pair = entry.split(";")[0];
        if (!pair.startsWith("discusr_session=")) continue;
        cookie = pair.endsWith("=") ? "" : pair;
      }
      const text = await response.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = { raw: text };
      }
      return { status: response.status, json };
    },
  };
}

before(async () => {
  const created = await createApp();
  closeApp = created.close;
  server = created.app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (closeApp) await closeApp();
});

async function signup(api, extra = {}) {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(16).slice(2, 6)}`;
  const response = await api.fetch("/api/auth/signup", {
    method: "POST",
    body: {
      name: extra.name || "Ada Lovelace",
      handle: extra.handle || `ada${stamp}`.replace(/[^a-z0-9]/g, "").slice(0, 20),
      email: extra.email || `ada${stamp}@example.com`,
      password: extra.password || "correct-horse",
      worldview: extra.worldview || "Christianity",
      ageConfirmed: true,
    },
  });
  assert.equal(response.status, 201, JSON.stringify(response.json));
  return response;
}

async function publish(api, text, extra = {}) {
  const response = await api.fetch("/api/posts", { method: "POST", body: { text, ...extra } });
  assert.equal(response.status, 201, JSON.stringify(response.json));
  return response.json.post;
}

test("schema version 3 is recorded for edit, pin, and boost", async () => {
  const version = await one("SELECT version FROM schema_migrations WHERE version = 3");
  assert.equal(Number(version.version), 3);
  const boosts = await one("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'boosts'");
  assert.equal(boosts.name, "boosts");
});

test("the author can edit, and a curse word is the same strike as a new post", async () => {
  const api = client();
  await signup(api, { name: "Edit Author" });
  const post = await publish(api, "A careful sentence about grace and law.", {
    source: { text: "For the law was given by Moses.", citation: "John 1:17" },
  });
  const same = await api.fetch(`/api/posts/${post.id}`, { method: "PATCH", body: { text: post.text } });
  assert.equal(same.status, 200);
  assert.equal(same.json.post.edited, false);

  const edited = await api.fetch(`/api/posts/${post.id}`, {
    method: "PATCH",
    body: { text: "A revised sentence about grace and law." },
  });
  assert.equal(edited.status, 200, JSON.stringify(edited.json));
  assert.equal(edited.json.post.text, "A revised sentence about grace and law.");
  assert.equal(edited.json.post.edited, true);
  assert.equal(edited.json.post.source.text, "For the law was given by Moses.");
  assert.equal(edited.json.post.source.citation, "John 1:17");

  const struck = await api.fetch(`/api/posts/${post.id}`, { method: "PATCH", body: { text: "this revision is shit" } });
  assert.equal(struck.status, 422);
  assert.equal(struck.json.code, "strike");
  assert.equal(struck.json.strikes, 1);
  const home = await api.fetch("/api/bootstrap");
  const saved = home.json.posts.find((item) => item.id === post.id);
  assert.equal(saved.text, "A revised sentence about grace and law.");
  assert.equal(saved.edited, true);

  const tooManyWords = await api.fetch(`/api/posts/${post.id}`, {
    method: "PATCH",
    body: { text: Array.from({ length: 301 }, () => "alpha").join(" ") },
  });
  assert.equal(tooManyWords.status, 400);
  const tooManyChars = await api.fetch(`/api/posts/${post.id}`, {
    method: "PATCH",
    body: { text: "a".repeat(8001) },
  });
  assert.equal(tooManyChars.status, 400);

  const other = client();
  await signup(other, { name: "Other Editor" });
  const denied = await other.fetch(`/api/posts/${post.id}`, { method: "PATCH", body: { text: "Not your sentence to revise." } });
  assert.equal(denied.status, 403);
});

test("a member can boost and undo, including their own post", async () => {
  const author = client();
  const booster = client();
  const authorUser = await signup(author, { name: "Boost Author" });
  const boosterUser = await signup(booster, { name: "Boost Fan" });
  const post = await publish(author, "What does repentance ask of the person who was harmed?");
  const own = await publish(booster, "I want this argument in front of the people who follow me.");

  const boosted = await booster.fetch(`/api/posts/${post.id}/boost`, { method: "POST", body: {} });
  assert.equal(boosted.status, 200, JSON.stringify(boosted.json));
  assert.equal(boosted.json.post.boosted, true);
  assert.equal(boosted.json.post.boosts, 1);
  assert.equal(boosted.json.boost.userId, boosterUser.json.user.id);
  assert.equal(boosted.json.boost.postId, post.id);

  const seen = await author.fetch("/api/bootstrap");
  const row = seen.json.posts.find((item) => item.id === post.id);
  assert.equal(row.boosts, 1);
  assert.equal(row.boosted, false);
  assert.ok(seen.json.boosts.some((item) => item.userId === boosterUser.json.user.id && item.postId === post.id));
  assert.ok(seen.json.notifications.some((item) => item.type === "boost" && item.postId === post.id));

  const undone = await booster.fetch(`/api/posts/${post.id}/boost`, { method: "POST", body: {} });
  assert.equal(undone.status, 200);
  assert.equal(undone.json.post.boosted, false);
  assert.equal(undone.json.post.boosts, 0);
  assert.equal(undone.json.boost, null);

  const selfBoost = await booster.fetch(`/api/posts/${own.id}/boost`, { method: "POST", body: {} });
  assert.equal(selfBoost.status, 200);
  assert.equal(selfBoost.json.post.boosts, 1);
  const notes = await one(
    "SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND type = 'boost' AND post_id = ?",
    [boosterUser.json.user.id, own.id],
  );
  assert.equal(Number(notes.n), 0);
  assert.equal(authorUser.json.user.handle.length > 0, true);
});

test("the author can pin one post, and pinning another replaces it", async () => {
  const api = client();
  const user = await signup(api, { name: "Pin Author" });
  const first = await publish(api, "The first argument I want at the top of my profile.");
  const second = await publish(api, "The second argument should replace the pin.");
  const pinned = await api.fetch(`/api/posts/${first.id}/pin`, { method: "POST", body: {} });
  assert.equal(pinned.status, 200, JSON.stringify(pinned.json));
  assert.equal(pinned.json.post.pinned, true);
  assert.equal(pinned.json.unpinnedId, null);

  const replaced = await api.fetch(`/api/posts/${second.id}/pin`, { method: "POST", body: {} });
  assert.equal(replaced.status, 200);
  assert.equal(replaced.json.post.pinned, true);
  assert.equal(replaced.json.unpinnedId, first.id);
  const home = await api.fetch("/api/bootstrap");
  assert.equal(home.json.posts.find((item) => item.id === first.id).pinned, false);
  assert.equal(home.json.posts.find((item) => item.id === second.id).pinned, true);

  const cleared = await api.fetch(`/api/posts/${second.id}/pin`, { method: "POST", body: {} });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.json.post.pinned, false);
  const stored = await one("SELECT pinned_post_id FROM users WHERE id = ?", [user.json.user.id]);
  assert.equal(stored.pinned_post_id, null);

  const other = client();
  await signup(other, { name: "Not The Author" });
  const denied = await other.fetch(`/api/posts/${first.id}/pin`, { method: "POST", body: {} });
  assert.equal(denied.status, 403);
});

test("the author can delete their post, and only the gold-check admin can delete someone else's", async () => {
  const author = client();
  const admin = client();
  await signup(author, { name: "Delete Author" });
  const adminUser = await signup(admin, { name: "Plain Reviewer" });
  const mine = await publish(author, "This sentence is mine to remove.");
  const theirs = await publish(author, "This sentence waits for the admin.");
  await author.fetch(`/api/posts/${mine.id}/pin`, { method: "POST", body: {} });
  await admin.fetch(`/api/posts/${mine.id}/boost`, { method: "POST", body: {} });

  const denied = await admin.fetch(`/api/posts/${mine.id}`, { method: "DELETE" });
  assert.equal(denied.status, 403);

  await qAdmin(adminUser.json.user.id, { admin: true, gold: false });
  const notGold = await admin.fetch(`/api/posts/${theirs.id}`, { method: "DELETE" });
  assert.equal(notGold.status, 403);

  const removed = await author.fetch(`/api/posts/${mine.id}`, { method: "DELETE" });
  assert.equal(removed.status, 200);
  assert.equal(removed.json.id, mine.id);
  const afterAuthor = await author.fetch("/api/bootstrap");
  assert.equal(afterAuthor.json.posts.some((item) => item.id === mine.id), false);
  assert.equal(afterAuthor.json.boosts.some((item) => item.postId === mine.id), false);
  const pin = await one("SELECT pinned_post_id FROM users WHERE id = ?", [afterAuthor.json.self.id]);
  assert.equal(pin.pinned_post_id, null);

  await qAdmin(adminUser.json.user.id, { admin: true, gold: true });
  const byAdmin = await admin.fetch(`/api/posts/${theirs.id}`, { method: "DELETE" });
  assert.equal(byAdmin.status, 200);
  const gone = await author.fetch("/api/bootstrap");
  assert.equal(gone.json.posts.some((item) => item.id === theirs.id), false);

  const missing = await author.fetch(`/api/posts/${theirs.id}`, { method: "DELETE" });
  assert.equal(missing.status, 404);
});

async function qAdmin(id, { admin, gold }) {
  const { q } = await import("../db.js");
  await q("UPDATE users SET is_admin = ?, gold_seal = ? WHERE id = ?", [admin ? 1 : 0, gold ? 1 : 0, id]);
}
