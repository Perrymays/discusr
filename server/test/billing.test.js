import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test, { after, before } from "node:test";
import Stripe from "stripe";

const dir = mkdtempSync(path.join(tmpdir(), "discusr-billing-"));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PLUS = "price_1UmDk7E4Dm0D8kUY2TAwdVQe";
const PRO = "price_1UmDkZE4Dm0D8kUYrRfEiFxR";
const PREMIUM = "price_1UmDkeE4Dm0D8kUY7vRfhrlo";
const secret = "whsec_test_discusr_billing";

process.env.DISCUSR_DB = path.join(dir, "billing.db");
process.env.DISCUSR_DATA_DIR = dir;
process.env.DISCUSR_SKIP_SEED = "1";
process.env.NODE_ENV = "test";
process.env.SCRYPT_N = "1024";
process.env.APP_URL = "http://127.0.0.1:5173";
process.env.STRIPE_SECRET_KEY = "sk_test_discusr_fixture";
process.env.STRIPE_WEBHOOK_SECRET = secret;
process.env.STRIPE_PRICE_PLUS = PLUS;
process.env.STRIPE_PRICE_PRO = PRO;
process.env.STRIPE_PRICE_PREMIUM = PREMIUM;
delete process.env.DATABASE_URL;
delete process.env.MODERATION_API_KEY;
delete process.env.ADMIN_EMAIL;
delete process.env.ADMIN_PASSWORD;

const { createApp } = await import("../app.js");
const { setStripeClientForTests, billingReturnBase, tierForPrice, WEBHOOK_EVENTS } = await import("../billing.js");
const { one } = await import("../db.js");

const stripe = new Stripe("sk_test_discusr_fixture");
const calls = [];
const subscriptions = new Map();

setStripeClientForTests({
  v1: {
    customers: {
      create: async (params, options) => {
        calls.push({ type: "customer", params, options });
        return { id: "cus_test_1" };
      },
    },
    checkout: {
      sessions: {
        create: async (params) => {
          calls.push({ type: "checkout", params });
          return { id: "cs_test_1", url: "https://checkout.stripe.com/c/pay/cs_test_1" };
        },
      },
    },
    billingPortal: {
      sessions: {
        create: async (params) => {
          calls.push({ type: "portal", params });
          return { url: "https://billing.stripe.com/p/session/test_session" };
        },
      },
    },
    subscriptions: {
      retrieve: async (id) => {
        calls.push({ type: "retrieve", id });
        const found = subscriptions.get(id);
        if (!found) throw new Error(`missing ${id}`);
        return found;
      },
    },
  },
  webhooks: stripe.webhooks,
});

let server;
let base;
let closeApp;

function client() {
  let cookie = "";
  return {
    async fetch(pathname, { method = "GET", body, raw } = {}) {
      const response = await fetch(`${base}${pathname}`, {
        method,
        headers: {
          ...(raw ? { "content-type": raw.type, "stripe-signature": raw.signature } : {}),
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
          ...(cookie ? { cookie } : {}),
        },
        body: raw ? raw.body : body !== undefined ? JSON.stringify(body) : undefined,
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

async function signup(api, name = "Ada Lovelace") {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(16).slice(2, 6)}`;
  const response = await api.fetch("/api/auth/signup", {
    method: "POST",
    body: {
      name,
      handle: `ada${stamp}`.replace(/[^a-z0-9]/g, "").slice(0, 20),
      email: `ada${stamp}@example.com`,
      password: "correct-horse",
      worldview: "Christianity",
      ageConfirmed: true,
    },
  });
  assert.equal(response.status, 201, JSON.stringify(response.json));
  return response.json.user;
}

function subscription({ id = "sub_1", status = "active", price = PLUS, userId, period = 1_800_000_000 }) {
  return {
    id,
    object: "subscription",
    customer: "cus_test_1",
    status,
    metadata: { user_id: userId, grant_seal: "1", gold_seal: "1" },
    items: { data: [{ id: "si_1", price: { id: price }, current_period_end: period }] },
  };
}

async function postWebhook(event) {
  const payload = JSON.stringify(event);
  const signature = await stripe.webhooks.generateTestHeaderStringAsync({ payload, secret });
  const response = await fetch(`${base}/api/stripe/webhook`, {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": signature },
    body: payload,
  });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: response.status, json };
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

test("production checkout returns to discusr.com and price ids map to tiers", () => {
  assert.equal(billingReturnBase({ isProd: true, appUrl: "http://localhost:5173" }), "https://discusr.com");
  assert.equal(billingReturnBase({ isProd: false, appUrl: "http://127.0.0.1:5173/" }), "http://127.0.0.1:5173");
  assert.equal(tierForPrice(PLUS), "plus");
  assert.equal(tierForPrice(PRO), "pro");
  assert.equal(tierForPrice(PREMIUM), "premium");
  assert.equal(tierForPrice("price_unknown"), "");
  assert.deepEqual(WEBHOOK_EVENTS, [
    "checkout.session.completed",
    "customer.subscription.created",
    "customer.subscription.updated",
    "customer.subscription.deleted",
    "invoice.payment_failed",
  ]);
});

test("subscribe, portal, and webhooks set the character limit without granting the seal", async () => {
  const version = await one("SELECT version FROM schema_migrations WHERE version = 5");
  assert.equal(Number(version.version), 5);
  await one("SELECT stripe_customer_id, stripe_subscription_id, stripe_status, stripe_tier, stripe_current_period_end, stripe_event_created FROM users LIMIT 1");

  const guest = client();
  const loggedOut = await guest.fetch("/api/stripe/checkout", { method: "POST", body: { plan: "plus" } });
  assert.equal(loggedOut.status, 401);

  const api = client();
  const user = await signup(api);
  const home = await api.fetch("/api/bootstrap");
  assert.equal(home.json.billing.enabled, true);
  assert.equal(home.json.self.plan.id, "free");
  assert.equal(home.json.self.plan.characters, 140);
  assert.equal(home.json.self.seal, false);
  assert.equal(home.json.self.sealGold, false);

  const unknown = await api.fetch("/api/stripe/checkout", { method: "POST", body: { plan: "seal" } });
  assert.equal(unknown.status, 400);
  const noPortal = await api.fetch("/api/stripe/portal", { method: "POST", body: {} });
  assert.equal(noPortal.status, 400);

  const freeLimit = await api.fetch("/api/posts", { method: "POST", body: { text: "a".repeat(141) } });
  assert.equal(freeLimit.status, 400);
  const freeOk = await api.fetch("/api/posts", { method: "POST", body: { text: "a".repeat(140) } });
  assert.equal(freeOk.status, 201, JSON.stringify(freeOk.json));

  const started = await api.fetch("/api/stripe/checkout", { method: "POST", body: { plan: "plus" } });
  assert.equal(started.status, 200, JSON.stringify(started.json));
  assert.equal(started.json.url, "https://checkout.stripe.com/c/pay/cs_test_1");
  const checkout = calls.find((call) => call.type === "checkout");
  assert.equal(checkout.params.mode, "subscription");
  assert.equal(checkout.params.client_reference_id, user.id);
  assert.equal(checkout.params.customer, "cus_test_1");
  assert.equal(checkout.params.line_items[0].price, PLUS);
  assert.equal(checkout.params.metadata.user_id, user.id);
  assert.equal(checkout.params.subscription_data.metadata.user_id, user.id);
  assert.match(checkout.params.success_url, /\/pricing\?notice=subscribed$/);
  assert.match(checkout.params.cancel_url, /\/pricing\?notice=canceled$/);
  assert.match(checkout.params.integration_identifier, /[a-z]{8}$/);
  assert.equal(checkout.params.payment_method_types, undefined);
  assert.equal(checkout.params.automatic_tax, undefined);
  const savedCustomer = await one("SELECT stripe_customer_id, gold_seal FROM users WHERE id = ?", [user.id]);
  assert.equal(savedCustomer.stripe_customer_id, "cus_test_1");
  assert.equal(Number(savedCustomer.gold_seal), 0);

  const again = await api.fetch("/api/stripe/checkout", { method: "POST", body: { plan: "pro" } });
  assert.equal(again.status, 200, JSON.stringify(again.json));
  assert.equal(calls.filter((call) => call.type === "customer").length, 1);
  assert.equal(calls.filter((call) => call.type === "checkout").at(-1).params.line_items[0].price, PRO);

  const portal = await api.fetch("/api/stripe/portal", { method: "POST", body: {} });
  assert.equal(portal.status, 200, JSON.stringify(portal.json));
  assert.equal(portal.json.url, "https://billing.stripe.com/p/session/test_session");
  assert.match(calls.find((call) => call.type === "portal").params.return_url, /\/settings$/);

  subscriptions.set("sub_1", subscription({ userId: user.id }));
  const completed = await postWebhook({
    id: "evt_checkout_1",
    object: "event",
    type: "checkout.session.completed",
    created: 1_700_000_100,
    data: {
      object: {
        id: "cs_test_1",
        object: "checkout.session",
        mode: "subscription",
        client_reference_id: user.id,
        customer: "cus_test_1",
        subscription: "sub_1",
        payment_status: "paid",
        metadata: { user_id: user.id, gold_seal: "1" },
      },
    },
  });
  assert.equal(completed.status, 200, JSON.stringify(completed.json));
  const replay = await postWebhook({
    id: "evt_checkout_1",
    object: "event",
    type: "checkout.session.completed",
    created: 1_700_000_100,
    data: { object: { id: "cs_test_1", mode: "subscription", client_reference_id: user.id, customer: "cus_test_1", subscription: "sub_1" } },
  });
  assert.equal(replay.status, 200);
  assert.equal(Number((await one("SELECT COUNT(*) AS n FROM stripe_events WHERE id = 'evt_checkout_1'")).n), 1);

  const entitled = await one("SELECT stripe_subscription_id, stripe_status, stripe_tier, stripe_current_period_end, gold_seal, is_admin FROM users WHERE id = ?", [user.id]);
  assert.equal(entitled.stripe_subscription_id, "sub_1");
  assert.equal(entitled.stripe_status, "active");
  assert.equal(entitled.stripe_tier, "plus");
  assert.equal(entitled.stripe_current_period_end, new Date(1_800_000_000 * 1000).toISOString());
  assert.equal(Number(entitled.gold_seal), 0);
  assert.equal(Number(entitled.is_admin), 0);
  const plusHome = await api.fetch("/api/bootstrap");
  assert.equal(plusHome.json.self.plan.id, "plus");
  assert.equal(plusHome.json.self.plan.characters, 500);
  assert.equal(plusHome.json.self.plan.subscriber, true);
  assert.equal(plusHome.json.self.seal, false);
  assert.equal(plusHome.json.self.sealGold, false);

  const longPost = await api.fetch("/api/posts", { method: "POST", body: { text: "b".repeat(500) } });
  assert.equal(longPost.status, 201, JSON.stringify(longPost.json));
  const tooLong = await api.fetch("/api/posts", { method: "POST", body: { text: "b".repeat(501) } });
  assert.equal(tooLong.status, 400);

  const stale = await postWebhook({
    id: "evt_old_cancel",
    object: "event",
    type: "customer.subscription.deleted",
    created: 1_700_000_050,
    data: { object: subscription({ status: "canceled", userId: user.id }) },
  });
  assert.equal(stale.status, 200);
  assert.equal((await one("SELECT stripe_status FROM users WHERE id = ?", [user.id])).stripe_status, "active");

  const failed = await postWebhook({
    id: "evt_invoice_1",
    object: "event",
    type: "invoice.payment_failed",
    created: 1_700_000_300,
    data: { object: { id: "in_1", object: "invoice", customer: "cus_test_1", subscription: "sub_1" } },
  });
  assert.equal(failed.status, 200, JSON.stringify(failed.json));
  assert.equal((await one("SELECT stripe_status, stripe_tier FROM users WHERE id = ?", [user.id])).stripe_status, "past_due");
  const pastDue = await api.fetch("/api/bootstrap");
  assert.equal(pastDue.json.self.plan.name, "Plus");
  assert.equal(pastDue.json.self.plan.characters, 140);
  assert.equal((await api.fetch("/api/posts", { method: "POST", body: { text: "c".repeat(141) } })).status, 400);
  assert.equal((await api.fetch("/api/posts", { method: "POST", body: { text: "A short note after the failed payment." } })).status, 201);

  subscriptions.set("sub_1", subscription({ userId: user.id, status: "active" }));
  const restored = await postWebhook({
    id: "evt_sub_restore",
    object: "event",
    type: "customer.subscription.updated",
    created: 1_700_000_400,
    data: { object: subscription({ userId: user.id, price: PRO, period: 1_800_000_100 }) },
  });
  assert.equal(restored.status, 200, JSON.stringify(restored.json));
  assert.equal((await one("SELECT stripe_tier, stripe_status FROM users WHERE id = ?", [user.id])).stripe_tier, "pro");
  assert.equal((await api.fetch("/api/posts", { method: "POST", body: { text: "d".repeat(2_000) } })).status, 201);
  assert.equal((await api.fetch("/api/posts", { method: "POST", body: { text: "d".repeat(10_001) } })).status, 400);

  const whileSubscribed = await api.fetch("/api/stripe/checkout", { method: "POST", body: { plan: "premium" } });
  assert.equal(whileSubscribed.json.url, "https://billing.stripe.com/p/session/test_session");
  const checkoutCount = calls.filter((call) => call.type === "checkout").length;

  const ended = await postWebhook({
    id: "evt_sub_deleted",
    object: "event",
    type: "customer.subscription.deleted",
    created: 1_700_000_500,
    data: { object: { ...subscription({ status: "canceled", userId: user.id, price: PRO }), current_period_end: 1_800_000_200 } },
  });
  assert.equal(ended.status, 200, JSON.stringify(ended.json));
  const afterEnd = await api.fetch("/api/bootstrap");
  assert.equal(afterEnd.json.self.plan.id, "free");
  assert.equal(afterEnd.json.self.plan.characters, 140);
  assert.equal(afterEnd.json.self.plan.subscriber, false);
  assert.equal(afterEnd.json.self.sealGold, false);
  assert.equal((await api.fetch("/api/posts", { method: "POST", body: { text: "e".repeat(141) } })).status, 400);
  assert.equal(Number((await one("SELECT gold_seal AS n FROM users WHERE id = ?", [user.id])).n), 0);

  const resubscribe = await api.fetch("/api/stripe/checkout", { method: "POST", body: { plan: "premium" } });
  assert.match(resubscribe.json.url, /^https:\/\/checkout\.stripe\.com\//);
  assert.equal(calls.filter((call) => call.type === "checkout").length, checkoutCount + 1);
  assert.equal(calls.filter((call) => call.type === "customer").length, 1);

  const patched = await api.fetch("/api/me", {
    method: "PATCH",
    body: { seal: true, sealGold: true, goldSeal: true, plan: "premium", stripe_tier: "premium" },
  });
  assert.equal(patched.status, 200, JSON.stringify(patched.json));
  assert.equal(patched.json.user.sealGold, false);
  assert.equal(patched.json.user.plan.id, "free");
  assert.equal((await one("SELECT stripe_tier FROM users WHERE id = ?", [user.id])).stripe_tier, "pro");

  const forged = await fetch(`${base}/api/stripe/webhook`, {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": "t=1,v1=deadbeef" },
    body: JSON.stringify({ id: "evt_forged", type: "customer.subscription.updated" }),
  });
  assert.equal(forged.status, 400);

  const other = client();
  const second = await signup(other, "Bo Billing");
  const createdOnly = await postWebhook({
    id: "evt_created_only",
    object: "event",
    type: "customer.subscription.created",
    created: 1_700_000_600,
    data: {
      object: {
        ...subscription({ id: "sub_2", userId: second.id, price: PREMIUM, status: "trialing" }),
        customer: "cus_test_2",
        items: { data: [{ id: "si_2", price: PREMIUM, current_period_end: 1_800_000_300 }] },
      },
    },
  });
  assert.equal(createdOnly.status, 200, JSON.stringify(createdOnly.json));
  const trialing = await other.fetch("/api/bootstrap");
  assert.equal(trialing.json.self.plan.id, "premium");
  assert.equal(trialing.json.self.plan.characters, 20_000);
  assert.equal(trialing.json.self.seal, false);
  assert.equal((await other.fetch("/api/posts", { method: "POST", body: { text: "f".repeat(20_000) } })).status, 201);
  assert.equal((await other.fetch("/api/posts", { method: "POST", body: { text: "f".repeat(20_001) } })).status, 400);

  const stranger = client();
  const third = await signup(stranger, "Cara Billing");
  const unknownPrice = await postWebhook({
    id: "evt_unknown_price",
    object: "event",
    type: "customer.subscription.updated",
    created: 1_700_000_700,
    data: { object: { ...subscription({ id: "sub_3", userId: third.id, price: "price_unknown" }), customer: "cus_test_3" } },
  });
  assert.equal(unknownPrice.status, 200, JSON.stringify(unknownPrice.json));
  assert.equal((await stranger.fetch("/api/bootstrap")).json.self.plan.characters, 140);
  assert.equal((await stranger.fetch("/api/posts", { method: "POST", body: { text: "g".repeat(141) } })).status, 400);
  assert.equal(Number((await one("SELECT gold_seal AS n FROM users WHERE id = ?", [third.id])).n), 0);
});

test("pricing and settings keep the press-and-spinner buttons and the seal off the plans", () => {
  const pricing = readFileSync(path.join(root, "src/pages/Pricing.jsx"), "utf8");
  const settings = readFileSync(path.join(root, "src/pages/Settings.jsx"), "utf8");
  const plan = readFileSync(path.join(root, "src/components/PlanCard.jsx"), "utf8");
  const profile = readFileSync(path.join(root, "src/pages/Profile.jsx"), "utf8");
  assert.match(pricing, /Coming soon/);
  assert.match(pricing, /Redirecting…/);
  assert.match(pricing, /Opening…/);
  assert.match(pricing, /aria-busy=\{busy === item\.id\}/);
  assert.match(pricing, /gold checkmark/);
  assert.match(pricing, /The Discusr Seal is earned/);
  assert.ok(settings.indexOf("<PlanCard />") < settings.indexOf("Appearance"));
  assert.match(plan, /Your plan/);
  assert.match(plan, /pending="Opening…"/);
  assert.match(plan, /aria-busy=\{busy\}/);
  assert.match(profile, /user\.plan\?\.name/);
});
