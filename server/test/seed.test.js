import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

const dir = mkdtempSync(path.join(tmpdir(), "discusr-seed-"));
process.env.DISCUSR_DB = path.join(dir, "seed.db");
process.env.DISCUSR_DATA_DIR = dir;
process.env.NODE_ENV = "test";
process.env.SCRYPT_N = "1024";
process.env.SEED_PASSWORD = "discusr-demo";
delete process.env.DATABASE_URL;
delete process.env.MODERATION_API_KEY;
delete process.env.ADMIN_EMAIL;
delete process.env.ADMIN_PASSWORD;
delete process.env.DISCUSR_SKIP_SEED;

const { migrate } = await import("../schema.js");
const { seedIfEmpty } = await import("../seed.js");
const { createApp } = await import("../app.js");
const { closeDb } = await import("../db.js");

test("seed builds Elena's strike, Seal progress, and earned seals from activity", async () => {
  await migrate();
  const seeded = await seedIfEmpty();
  assert.equal(seeded.seeded, true);
  const again = await seedIfEmpty();
  assert.equal(again.seeded, false);

  const created = await createApp();
  const server = created.app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const login = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "elenavoss@discusr.example", password: "discusr-demo" }),
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.getSetCookie()[0].split(";")[0];
    const home = await fetch(`${base}/api/bootstrap`, { headers: { cookie } });
    const body = await home.json();
    assert.equal(body.self.strikes, 1);
    assert.equal(body.self.seal, false);
    assert.equal(body.self.sealStats.traditions, 2);
    assert.ok(body.self.sealStats.posts >= 38);
    assert.ok(body.self.sealStats.accountDays >= 90);
    assert.ok(body.self.sealStats.cleanDays < 90);
    assert.equal(body.self.email, "elenavoss@discusr.example");
    const grace = body.users.find((user) => user.handle === "graceokello");
    const maya = body.users.find((user) => user.handle === "mayachen");
    assert.equal(grace.seal, true);
    assert.equal(maya.seal, true);
    assert.equal(grace.strikes, undefined);
    assert.equal(body.users.some((user) => user.handle === "ops"), false);
    assert.ok(body.posts.some((post) => post.id === "p1"));
    assert.ok(body.notifications.some((item) => item.title.startsWith("Strike 1 of 3")));
    assert.ok(body.conversations.some((item) => item.participantId === "david" && item.unread === 1));

    const ops = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "ops@discusr.example", password: "discusr-demo" }),
    });
    const opsCookie = ops.headers.getSetCookie()[0].split(";")[0];
    const review = await fetch(`${base}/api/admin/overview`, { headers: { cookie: opsCookie } });
    const overview = await review.json();
    assert.equal(review.status, 200);
    assert.ok(overview.strikes.some((strike) => strike.offendingText.includes("bullshit")));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await created.close();
    await closeDb();
  }
});
