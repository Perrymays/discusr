import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";

const dir = mkdtempSync(path.join(tmpdir(), "discusr-rules-"));
process.env.DISCUSR_DB = path.join(dir, "rules.db");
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

test("reserved names, faith tags, posting speed, and the gold seal stay server-enforced", async () => {
  const api = client();
  const reserved = await api.fetch("/api/auth/signup", {
    method: "POST",
    body: { name: "Discusr Admin", handle: "adaokname", email: "reserved-name@example.com", password: "correct-horse", worldview: "Christianity", ageConfirmed: true },
  });
  assert.equal(reserved.status, 400);
  assert.match(reserved.json.error, /reserved/i);
  const handle = await api.fetch("/api/auth/signup", {
    method: "POST",
    body: { name: "Ada Lovelace", handle: "adm1n", email: "reserved-handle@example.com", password: "correct-horse", worldview: "", ageConfirmed: true },
  });
  assert.equal(handle.status, 400);
  assert.match(handle.json.error, /reserved/i);

  const created = await api.fetch("/api/auth/signup", {
    method: "POST",
    body: { name: "Faith Tester", handle: "faithtester", email: "faith-tester@example.com", password: "correct-horse", worldview: "Islam", ageConfirmed: true },
  });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const subgroup = await api.fetch("/api/me", { method: "PATCH", body: { worldview: "Islam · Sunni" } });
  assert.equal(subgroup.status, 400);
  assert.match(subgroup.json.error, /faith tag/i);
  const other = await api.fetch("/api/me", { method: "PATCH", body: { worldview: "Other" } });
  assert.equal(other.status, 200);
  assert.equal(other.json.user.worldview, "Other");
  const cleared = await api.fetch("/api/me", { method: "PATCH", body: { worldview: "" } });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.json.user.worldview, "");

  const renamed = await api.fetch("/api/me", { method: "PATCH", body: { name: "Moderator" } });
  assert.equal(renamed.status, 400);
  const location = await api.fetch("/api/me", { method: "PATCH", body: { location: "sysadmin" } });
  assert.equal(location.status, 400);
  const mild = await api.fetch("/api/me", { method: "PATCH", body: { location: "a sole authority" } });
  assert.equal(mild.status, 200, JSON.stringify(mild.json));
  const cursed = await api.fetch("/api/me", { method: "PATCH", body: { name: "Faith Tester shit" } });
  assert.equal(cursed.status, 422);
  assert.equal(cursed.json.code, "strike");

  const gold = await api.fetch("/api/me", { method: "PATCH", body: { sealGold: true, goldSeal: true, name: "Faith Tester" } });
  assert.equal(gold.status, 200);
  assert.equal(gold.json.user.sealGold, false);
  assert.equal(Number((await one("SELECT gold_seal AS n FROM users WHERE id = ?", [created.json.user.id])).n), 0);

  let limited = null;
  for (let i = 0; i < 12; i += 1) {
    const response = await api.fetch("/api/posts", {
      method: "POST",
      body: { text: `A short note on grace number ${i} and the text.` },
    });
    if (response.status === 429) {
      limited = response;
      break;
    }
    assert.equal(response.status, 201, JSON.stringify(response.json));
  }
  assert.equal(limited?.status, 429);
  assert.match(limited.json.error, /quickly|limit/i);
});
