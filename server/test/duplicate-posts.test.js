import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";

const dir = mkdtempSync(path.join(tmpdir(), "discusr-dupes-"));
process.env.DISCUSR_DB = path.join(dir, "dupes.db");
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

async function signup(api) {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(16).slice(2, 6)}`;
  const response = await api.fetch("/api/auth/signup", {
    method: "POST",
    body: {
      name: "Dupe Tester",
      handle: `dupe${stamp}`.replace(/[^a-z0-9]/g, "").slice(0, 20),
      email: `dupe${stamp}@example.com`,
      password: "correct-horse",
      worldview: "Christianity",
      ageConfirmed: true,
    },
  });
  assert.equal(response.status, 201, JSON.stringify(response.json));
  return response;
}

test("repeated taps of the same post publish it once", async () => {
  const api = client();
  await signup(api);
  const text = "Grace and peace to all.";
  const results = await Promise.all([1, 2, 3].map(() => api.fetch("/api/posts", { method: "POST", body: { text } })));
  for (const result of results) assert.ok(result.status === 200 || result.status === 201, JSON.stringify(result.json));
  const ids = new Set(results.map((result) => result.json.post.id));
  assert.equal(ids.size, 1);
  assert.equal(results.filter((result) => result.status === 201).length, 1);

  const again = await api.fetch("/api/posts", { method: "POST", body: { text } });
  assert.equal(again.status, 200);
  assert.equal(again.json.post.id, results[0].json.post.id);

  const different = await api.fetch("/api/posts", { method: "POST", body: { text: "Grace and peace to everyone." } });
  assert.equal(different.status, 201);

  const feed = await api.fetch("/api/bootstrap");
  const mine = feed.json.posts.filter((post) => post.text === text);
  assert.equal(mine.length, 1);
});
