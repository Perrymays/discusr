import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";

const dir = mkdtempSync(path.join(tmpdir(), "discusr-instant-"));
process.env.DISCUSR_DB = path.join(dir, "instant.db");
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
const { setTextModelOverride } = await import("../moderate.js");

let server;
let base;
let closeApp;

const cleanModel = {
  profanity: false,
  profanityWorkaround: false,
  threatOfViolence: false,
  churchFatherQuoteException: false,
  fakeQuote: false,
  reason: "Clean.",
};

const flaggedModel = {
  profanity: false,
  profanityWorkaround: true,
  threatOfViolence: false,
  churchFatherQuoteException: false,
  fakeQuote: false,
  reason: "A workaround was used to sneak in a curse word.",
};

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
  setTextModelOverride(undefined);
  if (server) await new Promise((resolve) => server.close(resolve));
  if (closeApp) await closeApp();
});

async function signup(api) {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(16).slice(2, 6)}`;
  const response = await api.fetch("/api/auth/signup", {
    method: "POST",
    body: {
      name: "Instant Tester",
      handle: `fast${stamp}`.replace(/[^a-z0-9]/g, "").slice(0, 20),
      email: `fast${stamp}@example.com`,
      password: "correct-horse",
      worldview: "Christianity",
      ageConfirmed: true,
    },
  });
  assert.equal(response.status, 201, JSON.stringify(response.json));
  return response;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function until(check) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (await check()) return;
    await wait(20);
  }
  assert.fail("timed out waiting for background moderation");
}

test("a curse word is rejected by the word list before any model call", async () => {
  let called = false;
  setTextModelOverride(async () => {
    called = true;
    await wait(800);
    return flaggedModel;
  });
  try {
    const api = client();
    await signup(api);
    const started = Date.now();
    const response = await api.fetch("/api/posts", { method: "POST", body: { text: "this is shit" } });
    const elapsed = Date.now() - started;
    assert.equal(response.status, 422);
    assert.equal(response.json.code, "strike");
    assert.ok(elapsed < 400, `word-list rejection took ${elapsed}ms`);
    assert.equal(called, false);
    const saved = await one("SELECT id FROM posts WHERE body = ?", ["this is shit"]);
    assert.equal(saved, null);
  } finally {
    setTextModelOverride(undefined);
  }
});

test("a clean post is published before a slow model finishes, then hidden if the model flags it", async () => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  setTextModelOverride(async () => {
    await gate;
    return flaggedModel;
  });
  try {
    const api = client();
    const created = await signup(api);
    const text = "What does repentance ask of someone who was harmed?";
    const started = Date.now();
    const response = await api.fetch("/api/posts", { method: "POST", body: { text } });
    const elapsed = Date.now() - started;
    assert.equal(response.status, 201, JSON.stringify(response.json));
    assert.ok(elapsed < 400, `publish response took ${elapsed}ms while the model was still waiting`);
    const visible = await api.fetch("/api/bootstrap");
    assert.ok(visible.json.posts.some((post) => post.id === response.json.post.id));
    release();
    const id = response.json.post.id;
    await until(async () => {
      const row = await one("SELECT removed FROM posts WHERE id = ?", [id]);
      return row && Number(row.removed) === 1;
    });
    const strikes = await one("SELECT COUNT(*) AS n FROM strikes WHERE user_id = ?", [created.json.user.id]);
    assert.equal(Number(strikes.n), 1);
    const gone = await api.fetch("/api/bootstrap");
    assert.equal(gone.json.posts.some((post) => post.id === id), false);
  } finally {
    release();
    setTextModelOverride(undefined);
  }
});

test("an edit is saved immediately and put back if the model flags it", async () => {
  let mode = "allow";
  setTextModelOverride(async () => (mode === "flag" ? flaggedModel : cleanModel));
  try {
    const api = client();
    const created = await signup(api);
    const original = "A first sentence about grace and law.";
    const published = await api.fetch("/api/posts", { method: "POST", body: { text: original } });
    assert.equal(published.status, 201, JSON.stringify(published.json));
    await wait(40);
    mode = "flag";
    const revised = "A revised sentence about grace and law.";
    const started = Date.now();
    const edited = await api.fetch(`/api/posts/${published.json.post.id}`, { method: "PATCH", body: { text: revised } });
    const elapsed = Date.now() - started;
    assert.equal(edited.status, 200, JSON.stringify(edited.json));
    assert.equal(edited.json.post.text, revised);
    assert.ok(elapsed < 400, `edit response took ${elapsed}ms`);
    await until(async () => {
      const row = await one("SELECT body FROM posts WHERE id = ?", [published.json.post.id]);
      return row && row.body === original;
    });
    const strikes = await one(
      "SELECT COUNT(*) AS n FROM strikes WHERE user_id = ? AND resolved_at IS NULL",
      [created.json.user.id],
    );
    assert.equal(Number(strikes.n), 1);
  } finally {
    setTextModelOverride(undefined);
  }
});

test("a profile save returns before a slow model finishes and reverts a flagged bio", async () => {
  const api = client();
  const created = await signup(api);
  const original = "A calm bio about grace.";
  const kept = await api.fetch("/api/me", { method: "PATCH", body: { bio: original } });
  assert.equal(kept.status, 200, JSON.stringify(kept.json));
  assert.equal(kept.json.user.bio, original);
  let open = () => {};
  const gate = new Promise((resolve) => {
    open = resolve;
  });
  setTextModelOverride(async () => {
    await gate;
    return flaggedModel;
  });
  try {
    const revised = "A revised bio about grace and law.";
    const started = Date.now();
    const saved = await api.fetch("/api/me", { method: "PATCH", body: { bio: revised } });
    const elapsed = Date.now() - started;
    assert.equal(saved.status, 200, JSON.stringify(saved.json));
    assert.equal(saved.json.user.bio, revised);
    assert.ok(elapsed < 400, `profile save took ${elapsed}ms while the model was still waiting`);
    open();
    await until(async () => {
      const row = await one("SELECT bio FROM users WHERE id = ?", [created.json.user.id]);
      return row && row.bio === original;
    });
    const strikes = await one(
      "SELECT COUNT(*) AS n FROM strikes WHERE user_id = ? AND resolved_at IS NULL",
      [created.json.user.id],
    );
    assert.equal(Number(strikes.n), 1);
  } finally {
    open();
    setTextModelOverride(undefined);
  }
});
