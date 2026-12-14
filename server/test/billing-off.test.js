import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";

const dir = mkdtempSync(path.join(tmpdir(), "discusr-billing-off-"));
process.env.DISCUSR_DB = path.join(dir, "off.db");
process.env.DISCUSR_DATA_DIR = dir;
process.env.DISCUSR_SKIP_SEED = "1";
process.env.NODE_ENV = "test";
process.env.SCRYPT_N = "1024";
delete process.env.DATABASE_URL;
delete process.env.MODERATION_API_KEY;
delete process.env.ADMIN_EMAIL;
delete process.env.ADMIN_PASSWORD;
delete process.env.STRIPE_SECRET_KEY;
delete process.env.STRIPE_WEBHOOK_SECRET;
delete process.env.STRIPE_PRICE_PLUS;
delete process.env.STRIPE_PRICE_PRO;
delete process.env.STRIPE_PRICE_PREMIUM;

const { createApp } = await import("../app.js");
const { migrate } = await import("../schema.js");
const { one, closeDb } = await import("../db.js");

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
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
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
  else await closeDb();
});

test("without a Stripe key the app boots, plans stay closed, and free posts stop at 140", async () => {
  await migrate();
  const health = await client().fetch("/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.json.billing, false);
  const version = await one("SELECT version FROM schema_migrations WHERE version = 5");
  assert.equal(Number(version.version), 5);

  const api = client();
  const stamp = `${Date.now().toString(36)}${Math.random().toString(16).slice(2, 6)}`;
  const created = await api.fetch("/api/auth/signup", {
    method: "POST",
    body: {
      name: "Free Poster",
      handle: `free${stamp}`.slice(0, 20),
      email: `free${stamp}@example.com`,
      password: "correct-horse",
      worldview: "Judaism",
      ageConfirmed: true,
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const home = await api.fetch("/api/bootstrap");
  assert.equal(home.json.billing.enabled, false);
  assert.equal(home.json.self.plan.characters, 140);
  assert.equal(home.json.self.seal, false);
  assert.equal(home.json.self.sealGold, false);

  const checkout = await api.fetch("/api/stripe/checkout", { method: "POST", body: { plan: "plus" } });
  assert.equal(checkout.status, 503);
  const webhook = await fetch(`${base}/api/stripe/webhook`, {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": "t=1,v1=nope" },
    body: "{}",
  });
  assert.equal(webhook.status, 400);

  assert.equal((await api.fetch("/api/posts", { method: "POST", body: { text: "a".repeat(140) } })).status, 201);
  assert.equal((await api.fetch("/api/posts", { method: "POST", body: { text: "a".repeat(141) } })).status, 400);
  assert.equal(Number((await one("SELECT gold_seal AS n FROM users WHERE id = ?", [created.json.user.id])).n), 0);
});
