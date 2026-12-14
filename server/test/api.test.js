import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";

const dir = mkdtempSync(path.join(tmpdir(), "discusr-api-"));
process.env.DISCUSR_DB = path.join(dir, "api.db");
process.env.DISCUSR_DATA_DIR = dir;
process.env.DISCUSR_SKIP_SEED = "1";
process.env.NODE_ENV = "test";
process.env.SCRYPT_N = "1024";
process.env.VIOLENCE_POLICY = "block";
process.env.SEED_PASSWORD = "discusr-demo";
delete process.env.DATABASE_URL;
delete process.env.MODERATION_API_KEY;
delete process.env.ADMIN_EMAIL;
delete process.env.ADMIN_PASSWORD;

const { createApp } = await import("../app.js");
const { one, q } = await import("../db.js");
const { setVisionOverride } = await import("../moderate.js");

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
        if (!pair.startsWith("discusr_session=")) continue;
        cookie = pair.endsWith("=") ? "" : pair;
      }
      if (cookies.some((entry) => /Max-Age=0/i.test(entry))) cookie = "";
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

test("signup, session, logout, and password reset", async () => {
  const api = client();
  const created = await signup(api);
  assert.ok(created.json.devVerifyUrl);
  assert.equal(created.json.user.emailVerified, false);
  const home = await api.fetch("/api/bootstrap");
  assert.equal(home.json.self.handle, created.json.user.handle);
  const token = new URL(created.json.devVerifyUrl).searchParams.get("token");
  const verified = await api.fetch("/api/auth/verify", { method: "POST", body: { token } });
  assert.equal(verified.status, 200);
  const again = await api.fetch("/api/bootstrap");
  assert.equal(again.json.self.emailVerified, true);

  const loggedOut = await api.fetch("/api/auth/logout", { method: "POST", body: {} });
  assert.equal(loggedOut.status, 200);
  const guest = await api.fetch("/api/bootstrap");
  assert.equal(guest.json.self, null);

  const forgot = await client().fetch("/api/auth/forgot", { method: "POST", body: { email: created.json.user.email } });
  assert.equal(forgot.status, 200);
  assert.ok(forgot.json.devResetUrl);
  const resetToken = new URL(forgot.json.devResetUrl).searchParams.get("token");
  const reset = await client().fetch("/api/auth/reset", {
    method: "POST",
    body: { token: resetToken, password: "new-password-1" },
  });
  assert.equal(reset.status, 200);
  assert.equal(reset.json.user.email, created.json.user.email);
  const confirmed = await one("SELECT age_confirmed_at FROM users WHERE id = ?", [created.json.user.id]);
  assert.equal(Number.isNaN(Date.parse(confirmed.age_confirmed_at)), false);
});

test("a curse word strikes, three strikes suspend, and reinstatement is an ops action", async () => {
  const api = client();
  const created = await signup(api, { name: "Strike Tester" });
  const clean = await api.fetch("/api/posts", { method: "POST", body: { text: "What does the parable of the vineyard ask of a listener?" } });
  assert.equal(clean.status, 201, JSON.stringify(clean.json));
  assert.match(clean.json.post.text, /vineyard/);

  const words = ["this is shit", "f u c k", "absolute sh1t"];
  const results = [];
  for (const text of words) {
    results.push(await api.fetch("/api/posts", { method: "POST", body: { text } }));
  }
  assert.equal(results[0].status, 422);
  assert.equal(results[0].json.code, "strike");
  assert.equal(results[0].json.strikes, 1);
  assert.equal(results[1].json.strikes, 2);
  assert.equal(results[2].json.strikes, 3);
  assert.equal(results[2].json.suspended, true);

  const blocked = await api.fetch("/api/posts", { method: "POST", body: { text: "A calm sentence after suspension." } });
  assert.equal(blocked.status, 403);
  const edit = await api.fetch("/api/me", { method: "PATCH", body: { bio: "A revised bio after suspension." } });
  assert.equal(edit.status, 403);
  const home = await api.fetch("/api/bootstrap");
  assert.equal(home.json.self.status, "suspended");
  assert.equal(home.json.posts.some((post) => post.text === "this is shit"), false);
  const suspension = home.json.notifications.find((item) => item.type === "suspension");
  assert.match(suspension.body, /Reinstated/);
  assert.match(suspension.body, /Restricted/);
  assert.match(suspension.body, /Deactivated/);
  assert.doesNotMatch(suspension.body, /still to be defined/i);

  const appeal = await api.fetch("/api/appeals", {
    method: "POST",
    body: { body: "The detector treated a quotation as my own words. Please look again." },
  });
  assert.equal(appeal.status, 201);
  const list = await api.fetch("/api/appeals");
  assert.equal(list.json.appeals.length, 1);
  assert.match(list.json.strikes[0].offendingText, /sh1t|shit|f u c k/i);

  await q("UPDATE users SET is_admin = 1 WHERE id = ?", [created.json.user.id]);
  const review = await api.fetch("/api/admin/overview");
  assert.equal(review.status, 200);
  assert.ok(review.json.strikes.some((strike) => strike.userId === created.json.user.id));
  const updated = await api.fetch(`/api/admin/users/${created.json.user.id}/status`, {
    method: "POST",
    body: { status: "reinstated", note: "Quote exception, pending a written policy." },
  });
  assert.equal(updated.status, 400);

  const ops = client();
  const opsSignup = await signup(ops, { name: "Review Ops" });
  await q("UPDATE users SET is_admin = 1 WHERE id = ?", [opsSignup.json.user.id]);
  const changed = await ops.fetch(`/api/admin/users/${created.json.user.id}/status`, {
    method: "POST",
    body: { status: "reinstated", note: "Investigation placeholder." },
  });
  assert.equal(changed.status, 200);
  const afterReview = await api.fetch("/api/bootstrap");
  assert.equal(afterReview.json.self.status, "reinstated");
  assert.equal(afterReview.json.self.strikes, 0);
  assert.match(afterReview.json.notifications.find((item) => item.type === "status").body, /no violation/i);
  const posted = await api.fetch("/api/posts", { method: "POST", body: { text: "Back to the argument about the vineyard." } });
  assert.equal(posted.status, 201);

  const setStatus = (body) => ops.fetch(`/api/admin/users/${created.json.user.id}/status`, { method: "POST", body });
  const blank = await setStatus({ status: "restricted", note: "   " });
  assert.equal(blank.status, 400);
  assert.match(blank.json.error, /cited violation/i);
  const emptyDeactivated = await setStatus({ status: "deactivated" });
  assert.equal(emptyDeactivated.status, 400);
  const citation = "A threat of violence in a post on 12 December 2026.";
  const restricted = await setStatus({ status: "restricted", note: citation });
  assert.equal(restricted.status, 200);
  const restrictedHome = await api.fetch("/api/bootstrap");
  assert.equal(restrictedHome.json.self.status, "restricted");
  assert.equal(restrictedHome.json.self.statusNote, citation);
  assert.match(restrictedHome.json.notifications.find((item) => item.title === "Account restricted").body, new RegExp(citation));
  const habitual = "Habitual curse words after two prior restrictions.";
  const deactivated = await setStatus({ status: "deactivated", note: habitual });
  assert.equal(deactivated.status, 200);
  const deactivatedHome = await api.fetch("/api/bootstrap");
  assert.equal(deactivatedHome.json.self.status, "deactivated");
  assert.equal(deactivatedHome.json.self.statusNote, habitual);
  const locked = await client().fetch("/api/auth/login", {
    method: "POST",
    body: { email: created.json.user.email, password: "correct-horse" },
  });
  assert.equal(locked.status, 403);
  assert.match(locked.json.error, /Habitual curse words/);
});

test("attributed quotes, threats, hell, and the word limit", async () => {
  const api = client();
  await signup(api, { name: "Quote Tester" });
  const quoted = await api.fetch("/api/posts", {
    method: "POST",
    body: {
      text: "I want the line in front of us before I answer it.",
      source: { text: "You are fit for shit and for nothing better.", citation: "John Chrysostom, Homily 17" },
    },
  });
  assert.equal(quoted.status, 201, JSON.stringify(quoted.json));
  assert.equal(quoted.json.post.source.citation, "John Chrysostom, Homily 17");

  const before = await api.fetch("/api/bootstrap");
  const threat = await api.fetch("/api/posts", { method: "POST", body: { text: "I will kill you for that reading." } });
  assert.equal(threat.status, 422);
  assert.equal(threat.json.code, "threat");
  assert.equal(threat.json.strikes, before.json.self.strikes + 1);
  const after = await api.fetch("/api/bootstrap");
  assert.equal(after.json.self.strikes, before.json.self.strikes + 1);
  assert.notEqual(after.json.self.status, "suspended");
  await q("UPDATE users SET is_admin = 1 WHERE id = ?", [before.json.self.id]);
  const review = await api.fetch("/api/admin/overview");
  assert.equal(review.status, 200);
  assert.ok(review.json.strikes.some((strike) => strike.userId === before.json.self.id && /violence/i.test(strike.reason)));

  const hell = await api.fetch("/api/posts", { method: "POST", body: { text: "What does hell mean in this parable, if it is a picture and not a map?" } });
  assert.equal(hell.status, 201);

  const tooLong = await api.fetch("/api/posts", {
    method: "POST",
    body: { text: Array.from({ length: 301 }, () => "alpha").join(" ") },
  });
  assert.equal(tooLong.status, 400);
  const longQuote = await api.fetch("/api/posts", {
    method: "POST",
    body: {
      text: "The quotation is long. My comment is not.",
      source: { text: Array.from({ length: 301 }, () => "logos").join(" "), citation: "Augustine, Confessions" },
    },
  });
  assert.equal(longQuote.status, 201, JSON.stringify(longQuote.json));
});

test("avatar upload, follow, reaction, search, and direct messages", async () => {
  const ada = client();
  const bo = client();
  const adaUser = await signup(ada, { name: "Ada Search", worldview: "Judaism" });
  const boUser = await signup(bo, { name: "Bo Search", worldview: "Islam" });
  const held = await ada.fetch("/api/me", {
    method: "PATCH",
    body: { photo: PNG, bio: "I argue slowly and cite the page." },
  });
  assert.equal(held.status, 200, JSON.stringify(held.json));
  assert.equal(held.json.user.photo, null);
  assert.equal(held.json.photoReview.status, "pending");
  assert.match(held.json.photoReview.message, /held for review/i);
  setVisionOverride(async () => ({ acceptable: true, category: "person", reason: "A person." }));
  let saved;
  try {
    saved = await ada.fetch("/api/me", {
      method: "PATCH",
      body: { photo: PNG, bio: "I argue slowly and cite the page." },
    });
  } finally {
    setVisionOverride(undefined);
  }
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  assert.match(saved.json.user.photo, /^\/uploads\/avatar\//);
  const file = await fetch(`${base}${saved.json.user.photo}`);
  assert.equal(file.status, 200);
  await q("UPDATE users SET is_admin = 1 WHERE id = ?", [adaUser.json.user.id]);
  let photos = null;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    photos = await ada.fetch("/api/admin/overview");
    const reviews = photos.json.photoReviews || [];
    const approved = reviews.some((item) => item.userId === adaUser.json.user.id && item.status === "approved");
    const pending = reviews.some((item) => item.userId === adaUser.json.user.id && item.status === "pending");
    if (approved && pending) break;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.ok(photos.json.photoReviews.some((item) => item.userId === adaUser.json.user.id && item.status === "approved"));
  assert.ok(photos.json.photoReviews.some((item) => item.userId === adaUser.json.user.id && item.status === "pending"));

  const post = await bo.fetch("/api/posts", {
    method: "POST",
    body: { text: "Tawhid is the claim I need restated before anyone rebuts it. Searchtoken zeta." },
  });
  assert.equal(post.status, 201);
  const liked = await ada.fetch(`/api/posts/${post.json.post.id}/react`, { method: "POST", body: { kind: "well_argued" } });
  assert.equal(liked.status, 200);
  assert.equal(liked.json.post.wellArguedByMe, true);
  assert.equal(liked.json.post.wellArgued, 1);

  const follow = await ada.fetch(`/api/follows/${boUser.json.user.id}`, { method: "POST", body: {} });
  assert.equal(follow.status, 200);
  assert.equal(follow.json.user.followedByMe, true);
  assert.equal(follow.json.self.followingCount, 1);

  const found = await ada.fetch("/api/search?q=Searchtoken");
  assert.equal(found.status, 200);
  assert.ok(found.json.posts.some((item) => item.id === post.json.post.id));
  const people = await ada.fetch("/api/search?q=Bo%20Search");
  assert.ok(people.json.users.some((user) => user.id === boUser.json.user.id));

  const conversation = await ada.fetch("/api/conversations", { method: "POST", body: { userId: boUser.json.user.id } });
  assert.equal(conversation.status, 201);
  const sent = await ada.fetch(`/api/conversations/${conversation.json.id}/messages`, {
    method: "POST",
    body: { text: "Can you restate tawhid in one sentence I could sign?" },
  });
  assert.equal(sent.status, 201);
  const cursed = await ada.fetch(`/api/conversations/${conversation.json.id}/messages`, {
    method: "POST",
    body: { text: "this reply is bullshit" },
  });
  assert.equal(cursed.status, 422);
  assert.equal(cursed.json.code, "strike");
  const thread = await bo.fetch("/api/bootstrap");
  const convo = thread.json.conversations.find((item) => item.id === conversation.json.id);
  assert.equal(convo.messages.length, 1);
  const struck = await ada.fetch("/api/bootstrap");
  assert.equal(struck.json.self.strikes, 1);
  assert.equal(adaUser.json.user.handle, struck.json.self.handle);
});

test("signup rejects an account that does not confirm age 16 and the rules", async () => {
  const api = client();
  const missing = await api.fetch("/api/auth/signup", {
    method: "POST",
    body: { name: "Young User", handle: "younguser1", email: "young@example.com", password: "correct-horse", worldview: "" },
  });
  assert.equal(missing.status, 400);
  assert.match(missing.json.error, /16/);
  assert.match(missing.json.error, /Community Rules/);
  const declined = await api.fetch("/api/auth/signup", {
    method: "POST",
    body: { name: "Young User", handle: "younguser2", email: "young2@example.com", password: "correct-horse", worldview: "", ageConfirmed: "yes" },
  });
  assert.equal(declined.status, 400);
  assert.equal(await one("SELECT id FROM users WHERE email = 'young@example.com'"), null);
  assert.equal(await one("SELECT id FROM users WHERE email = 'young2@example.com'"), null);
});

test("nothing sells the seal through a billing route", async () => {
  const api = client();
  assert.equal((await api.fetch("/api/billing")).status, 404);
  const checkout = await api.fetch("/api/stripe/checkout", { method: "POST", body: { plan: "premium" } });
  assert.equal(checkout.status, 401);
});
