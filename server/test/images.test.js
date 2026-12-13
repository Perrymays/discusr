import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test, { after, before } from "node:test";

const dir = mkdtempSync(path.join(tmpdir(), "discusr-images-"));
process.env.DISCUSR_DB = path.join(dir, "images.db");
process.env.DISCUSR_DATA_DIR = dir;
process.env.DISCUSR_SKIP_SEED = "1";
process.env.NODE_ENV = "test";
process.env.SCRYPT_N = "1024";
delete process.env.DATABASE_URL;
delete process.env.MODERATION_API_KEY;
delete process.env.ADMIN_EMAIL;
delete process.env.ADMIN_PASSWORD;

const { createApp } = await import("../app.js");
const { one } = await import("../db.js");
const { PHOTO_REJECTION, setVisionOverride } = await import("../moderate.js");

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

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
        if (pair.startsWith("discusr_session=")) cookie = pair;
      }
      const text = await response.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = { raw: text };
      }
      return { status: response.status, json, text };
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
  setVisionOverride(undefined);
  if (server) await new Promise((resolve) => server.close(resolve));
  if (closeApp) await closeApp();
});

test("uploaded images are stored in the database and served with a long cache", async () => {
  const api = client();
  const stamp = `${Date.now().toString(36)}${Math.random().toString(16).slice(2, 6)}`;
  const signup = await api.fetch("/api/auth/signup", {
    method: "POST",
    body: {
      name: "Image Tester",
      handle: `img${stamp}`.replace(/[^a-z0-9]/g, "").slice(0, 20),
      email: `img${stamp}@example.com`,
      password: "correct-horse",
      worldview: "",
      ageConfirmed: true,
    },
  });
  assert.equal(signup.status, 201, JSON.stringify(signup.json));
  setVisionOverride(async () => ({ acceptable: true, category: "person", reason: "A person." }));
  const saved = await api.fetch("/api/me", { method: "PATCH", body: { photo: PNG } });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  assert.match(saved.json.user.photo, /^\/uploads\/avatar\/.+\.jpg$/);
  const row = await one("SELECT content_type, length(data) AS n FROM images WHERE key = ?", [saved.json.user.photo.slice("/uploads/".length)]);
  assert.equal(row.content_type, "image/jpeg");
  assert.ok(Number(row.n) > 0);
  const file = await fetch(`${base}${saved.json.user.photo}`);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get("content-type"), "image/jpeg");
  assert.match(file.headers.get("cache-control") || "", /immutable/);
  assert.match(file.headers.get("cache-control") || "", /max-age=31536000/);
  const bytes = Buffer.from(await file.arrayBuffer());
  assert.ok(bytes.length > 0);
  const missing = await fetch(`${base}/uploads/avatar/missing-photo.png`);
  assert.equal(missing.status, 404);
});

test("a slow photo review does not block save, and a rejection removes the photo", async () => {
  const api = client();
  const stamp = `${Date.now().toString(36)}${Math.random().toString(16).slice(2, 6)}`;
  const signup = await api.fetch("/api/auth/signup", {
    method: "POST",
    body: {
      name: "Photo Wait",
      handle: `ph${stamp}`.replace(/[^a-z0-9]/g, "").slice(0, 20),
      email: `ph${stamp}@example.com`,
      password: "correct-horse",
      worldview: "",
      ageConfirmed: true,
    },
  });
  assert.equal(signup.status, 201, JSON.stringify(signup.json));
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  setVisionOverride(async () => {
    await gate;
    return { acceptable: false, category: "other", reason: "A landscape." };
  });
  try {
    const started = Date.now();
    const saved = await api.fetch("/api/me", { method: "PATCH", body: { photo: PNG } });
    const elapsed = Date.now() - started;
    assert.equal(saved.status, 200, JSON.stringify(saved.json));
    assert.match(saved.json.user.photo, /^\/uploads\/avatar\//);
    assert.ok(elapsed < 400, `profile photo save took ${elapsed}ms`);
    release();
    const userId = signup.json.user.id;
    let removed = null;
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const row = await one("SELECT avatar_url FROM users WHERE id = ?", [userId]);
      const note = await one(
        "SELECT body FROM notifications WHERE user_id = ? AND type = 'photo' ORDER BY created_at DESC LIMIT 1",
        [userId],
      );
      if ((row?.avatar_url || null) !== saved.json.user.photo && note) {
        removed = { photo: row?.avatar_url || null, body: note.body };
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.ok(removed, "timed out waiting for the photo to be removed");
    assert.equal(removed.photo, null);
    assert.equal(removed.body, PHOTO_REJECTION);
  } finally {
    release();
    setVisionOverride(undefined);
  }
});

test("a missing profile photo falls back to initials", () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const avatar = readFileSync(path.join(root, "src/components/Avatar.jsx"), "utf8");
  assert.match(avatar, /onError=\{\(\) => setBroken\(true\)\}/);
  assert.match(avatar, /user\.initials/);
});
