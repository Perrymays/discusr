import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test, { after, before } from "node:test";
import Stripe from "stripe";
import { characterLimit } from "../../src/plans.js";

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
const { one, q } = await import("../db.js");
const { migrate } = await import("../schema.js");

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
  assert.match(profile, /complimentary, for life/);
  assert.match(pricing, /is active for life/);
  assert.match(pricing, /!plan\?\.complimentary/);
  assert.match(plan, /is active for life/);
  assert.match(plan, /This plan is complimentary/);
  assert.match(plan, /plan\.subscriber && !plan\.complimentary/);
});

test("a complimentary premium plan keeps 20,000 characters when Stripe events downgrade", async () => {
  const api = client();
  const stamp = `${Date.now().toString(36)}${Math.random().toString(16).slice(2, 6)}`;
  const created = await api.fetch("/api/auth/signup", {
    method: "POST",
    body: {
      name: "Pat Comp",
      handle: `comp${stamp}`.replace(/[^a-z0-9]/g, "").slice(0, 20),
      email: `comp${stamp}@example.com`,
      password: "correct-horse",
      worldview: "Buddhism",
      ageConfirmed: true,
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const user = created.json.user;
  await q(
    "UPDATE users SET comp_plan = 'premium', stripe_customer_id = NULL, stripe_subscription_id = NULL, stripe_status = NULL, stripe_tier = NULL, stripe_current_period_end = NULL, gold_seal = 0, is_admin = 0 WHERE id = ?",
    [user.id],
  );

  const home = await api.fetch("/api/bootstrap");
  assert.equal(home.json.self.plan.id, "premium");
  assert.equal(home.json.self.plan.name, "Premium");
  assert.equal(home.json.self.plan.characters, 20_000);
  assert.equal(home.json.self.plan.complimentary, true);
  assert.equal(home.json.self.plan.lifetime, true);
  assert.equal(home.json.self.plan.subscriber, false);
  assert.equal(home.json.self.plan.currentPeriodEnd, null);
  assert.equal(home.json.self.seal, false);
  assert.equal(home.json.self.sealGold, false);

  const checkouts = calls.filter((call) => call.type === "checkout").length;
  const customers = calls.filter((call) => call.type === "customer").length;
  const checkout = await api.fetch("/api/stripe/checkout", { method: "POST", body: { plan: "plus" } });
  assert.equal(checkout.status, 400);
  assert.match(checkout.json.error, /complimentary/i);
  const portal = await api.fetch("/api/stripe/portal", { method: "POST", body: {} });
  assert.equal(portal.status, 400);
  assert.match(portal.json.error, /complimentary/i);
  assert.equal(calls.filter((call) => call.type === "checkout").length, checkouts);
  assert.equal(calls.filter((call) => call.type === "customer").length, customers);
  assert.equal((await one("SELECT stripe_customer_id AS id FROM users WHERE id = ?", [user.id])).id, null);

  assert.equal((await api.fetch("/api/posts", { method: "POST", body: { text: "p".repeat(20_000) } })).status, 201);
  assert.equal((await api.fetch("/api/posts", { method: "POST", body: { text: "p".repeat(20_001) } })).status, 400);

  subscriptions.set("sub_life", subscription({ id: "sub_life", userId: user.id, price: PLUS, status: "active" }));
  const events = [
    {
      id: "evt_life_checkout",
      object: "event",
      type: "checkout.session.completed",
      created: 1_710_000_100,
      data: {
        object: {
          id: "cs_life",
          object: "checkout.session",
          mode: "subscription",
          client_reference_id: user.id,
          customer: "cus_life",
          subscription: "sub_life",
          metadata: { user_id: user.id, gold_seal: "1", comp_plan: "" },
        },
      },
    },
    {
      id: "evt_life_created",
      object: "event",
      type: "customer.subscription.created",
      created: 1_710_000_200,
      data: { object: { ...subscription({ id: "sub_life", userId: user.id, price: PLUS, status: "active" }), customer: "cus_life" } },
    },
    {
      id: "evt_life_updated",
      object: "event",
      type: "customer.subscription.updated",
      created: 1_710_000_300,
      data: { object: { ...subscription({ id: "sub_life", userId: user.id, price: PLUS, status: "active" }), customer: "cus_life", metadata: { user_id: user.id, grant_seal: "1", gold_seal: "1", comp_plan: "free" } } },
    },
    {
      id: "evt_life_deleted",
      object: "event",
      type: "customer.subscription.deleted",
      created: 1_710_000_400,
      data: { object: { ...subscription({ id: "sub_life", userId: user.id, price: PLUS, status: "canceled" }), customer: "cus_life" } },
    },
    {
      id: "evt_life_failed",
      object: "event",
      type: "invoice.payment_failed",
      created: 1_710_000_500,
      data: { object: { id: "in_life", object: "invoice", customer: "cus_life", subscription: "sub_life", metadata: { user_id: user.id, gold_seal: "1" } } },
    },
  ];
  for (const event of events) {
    const response = await postWebhook(event);
    assert.equal(response.status, 200, `${event.type} ${JSON.stringify(response.json)}`);
    const next = await api.fetch("/api/bootstrap");
    assert.equal(next.json.self.plan.id, "premium", event.type);
    assert.equal(next.json.self.plan.characters, 20_000, event.type);
    assert.equal(next.json.self.plan.complimentary, true, event.type);
    assert.equal(next.json.self.plan.subscriber, false, event.type);
    assert.equal(next.json.self.seal, false, event.type);
    assert.equal(next.json.self.sealGold, false, event.type);
    const row = await one("SELECT comp_plan, gold_seal, is_admin FROM users WHERE id = ?", [user.id]);
    assert.equal(row.comp_plan, "premium", event.type);
    assert.equal(Number(row.gold_seal), 0, event.type);
    assert.equal(Number(row.is_admin), 0, event.type);
  }
  const stripeRow = await one("SELECT stripe_status, stripe_tier, comp_plan FROM users WHERE id = ?", [user.id]);
  assert.equal(stripeRow.stripe_status, "past_due");
  assert.equal(stripeRow.stripe_tier, "plus");
  assert.equal(stripeRow.comp_plan, "premium");
  assert.equal((await api.fetch("/api/posts", { method: "POST", body: { text: "q".repeat(20_000) } })).status, 201);
  assert.equal((await api.fetch("/api/posts", { method: "POST", body: { text: "q".repeat(20_001) } })).status, 400);

  const patched = await api.fetch("/api/me", {
    method: "PATCH",
    body: { comp_plan: null, compPlan: "free", goldSeal: true, seal: true, sealGold: true, plan: "free" },
  });
  assert.equal(patched.status, 200, JSON.stringify(patched.json));
  assert.equal(patched.json.user.plan.id, "premium");
  assert.equal(patched.json.user.plan.characters, 20_000);
  assert.equal(patched.json.user.sealGold, false);
  assert.equal(patched.json.user.seal, false);
  assert.equal((await one("SELECT comp_plan FROM users WHERE id = ?", [user.id])).comp_plan, "premium");
});

test("startup migration grants @cheese4yooh lifetime premium without the seal", async () => {
  const version = await one("SELECT version FROM schema_migrations WHERE version = 6");
  assert.equal(Number(version.version), 6);

  const api = client();
  const created = await api.fetch("/api/auth/signup", {
    method: "POST",
    body: {
      name: "Cheese",
      handle: "cheese4yooh",
      email: "cheese4yooh@example.com",
      password: "correct-horse",
      worldview: "Hinduism",
      ageConfirmed: true,
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const bystander = client();
  const other = await bystander.fetch("/api/auth/signup", {
    method: "POST",
    body: {
      name: "Gold Bystander",
      handle: "goldbystander",
      email: "goldbystander@example.com",
      password: "correct-horse",
      worldview: "Judaism",
      ageConfirmed: true,
    },
  });
  assert.equal(other.status, 201, JSON.stringify(other.json));
  await q("UPDATE users SET handle = 'Cheese4YoOh', comp_plan = NULL, gold_seal = 0, is_admin = 0 WHERE id = ?", [created.json.user.id]);
  await q("UPDATE users SET gold_seal = 1, is_admin = 1, comp_plan = NULL WHERE id = ?", [other.json.user.id]);

  await migrate();
  await migrate();

  const cheese = await one("SELECT handle, comp_plan, gold_seal, is_admin, status FROM users WHERE id = ?", [created.json.user.id]);
  assert.equal(cheese.handle, "Cheese4YoOh");
  assert.equal(cheese.comp_plan, "premium");
  assert.equal(Number(cheese.gold_seal), 0);
  assert.equal(Number(cheese.is_admin), 0);
  assert.equal(cheese.status, "active");
  const kept = await one("SELECT comp_plan, gold_seal, is_admin, handle FROM users WHERE id = ?", [other.json.user.id]);
  assert.equal(kept.comp_plan, null);
  assert.equal(Number(kept.gold_seal), 1);
  assert.equal(Number(kept.is_admin), 1);
  assert.equal(kept.handle, "goldbystander");

  await q("UPDATE users SET comp_plan = NULL WHERE id = ?", [created.json.user.id]);
  await migrate();
  const again = await one("SELECT comp_plan, gold_seal, is_admin FROM users WHERE id = ?", [created.json.user.id]);
  assert.equal(again.comp_plan, "premium");
  assert.equal(Number(again.gold_seal), 0);
  assert.equal(Number(again.is_admin), 0);
  assert.equal(Number((await one("SELECT gold_seal AS n FROM users WHERE id = ?", [other.json.user.id])).n), 1);

  const home = await api.fetch("/api/bootstrap");
  assert.equal(home.json.self.plan.id, "premium");
  assert.equal(home.json.self.plan.name, "Premium");
  assert.equal(home.json.self.plan.characters, 20_000);
  assert.equal(home.json.self.plan.complimentary, true);
  assert.equal(home.json.self.plan.lifetime, true);
  assert.equal(home.json.self.plan.subscriber, false);
  assert.equal(home.json.self.seal, false);
  assert.equal(home.json.self.sealGold, false);
  assert.equal((await api.fetch("/api/posts", { method: "POST", body: { text: "c".repeat(20_000) } })).status, 201);
  assert.equal((await api.fetch("/api/posts", { method: "POST", body: { text: "c".repeat(20_001) } })).status, 400);
  const portal = await api.fetch("/api/stripe/portal", { method: "POST", body: {} });
  assert.equal(portal.status, 400);
  const checkout = await api.fetch("/api/stripe/checkout", { method: "POST", body: { plan: "premium" } });
  assert.equal(checkout.status, 400);
  assert.match(checkout.json.error, /complimentary/i);
});

test("Discusr Admin keeps a 20,000 character limit and other members keep theirs", async () => {
  assert.equal(characterLimit(null, null, null), 140);
  assert.equal(characterLimit("plus", "active", null), 500);
  assert.equal(characterLimit("pro", "active", null), 10_000);
  assert.equal(characterLimit("premium", "active", null), 20_000);
  assert.equal(characterLimit("premium", "canceled", null), 140);
  assert.equal(characterLimit("plus", "past_due", null), 140);
  assert.equal(characterLimit("plus", "active", "premium"), 20_000);

  const adminApi = client();
  const created = await signup(adminApi, "Michael Perry");
  const memberApi = client();
  const member = await signup(memberApi, "Ordinary Member");
  const flaggedId = "flagged-admin-limit";
  await q(
    `INSERT INTO users (
      id, email, handle, name, password_hash, color, initials, banner, created_at, status, is_admin, gold_seal, comp_plan
    ) VALUES (?, 'flagged-admin@example.com', 'flaggedadmin', 'Flagged Member', 'x', '#000', 'FM', 'x', ?, 'active', 1, 0, NULL)`,
    [flaggedId, new Date().toISOString()],
  );

  await q(
    "UPDATE users SET email = ?, handle = 'discusr', name = 'Discusr Admin', is_admin = 1, gold_seal = 1, comp_plan = NULL, stripe_customer_id = NULL, stripe_subscription_id = NULL, stripe_status = NULL, stripe_tier = NULL, stripe_current_period_end = NULL WHERE id = ?",
    ["Michael.Perry@theboaco.com", created.id],
  );
  await migrate();

  const adminRow = await one("SELECT email, handle, name, comp_plan, gold_seal, is_admin FROM users WHERE id = ?", [created.id]);
  assert.equal(adminRow.email, "Michael.Perry@theboaco.com");
  assert.equal(adminRow.handle, "discusr");
  assert.equal(adminRow.name, "Discusr Admin");
  assert.equal(adminRow.comp_plan, "premium");
  assert.equal(Number(adminRow.gold_seal), 1);
  assert.equal(Number(adminRow.is_admin), 1);

  const home = await adminApi.fetch("/api/bootstrap");
  assert.equal(home.json.self.plan.id, "premium");
  assert.equal(home.json.self.plan.characters, 20_000);
  assert.equal(home.json.self.plan.complimentary, true);
  assert.equal(home.json.self.plan.lifetime, true);
  assert.equal(home.json.self.sealGold, true);
  assert.equal(home.json.self.seal, false);
  assert.equal(home.json.self.isAdmin, true);
  assert.equal((await adminApi.fetch("/api/posts", { method: "POST", body: { text: "a".repeat(20_000) } })).status, 201);
  assert.equal((await adminApi.fetch("/api/posts", { method: "POST", body: { text: "a".repeat(20_001) } })).status, 400);

  const freeHome = await memberApi.fetch("/api/bootstrap");
  assert.equal(freeHome.json.self.plan.id, "free");
  assert.equal(freeHome.json.self.plan.characters, 140);
  assert.equal(freeHome.json.self.plan.complimentary, false);
  assert.equal(freeHome.json.self.sealGold, false);
  assert.equal(freeHome.json.self.seal, false);
  assert.equal((await memberApi.fetch("/api/posts", { method: "POST", body: { text: "m".repeat(140) } })).status, 201);
  assert.equal((await memberApi.fetch("/api/posts", { method: "POST", body: { text: "m".repeat(141) } })).status, 400);

  const flagged = await one("SELECT comp_plan, gold_seal, is_admin, stripe_tier, stripe_status FROM users WHERE id = ?", [flaggedId]);
  assert.equal(flagged.comp_plan, null);
  assert.equal(Number(flagged.gold_seal), 0);
  assert.equal(Number(flagged.is_admin), 1);
  assert.equal(characterLimit(flagged.stripe_tier, flagged.stripe_status, flagged.comp_plan), 140);

  subscriptions.set("sub_admin", subscription({ id: "sub_admin", userId: created.id, price: PLUS, status: "active" }));
  const events = [
    {
      id: "evt_admin_checkout",
      object: "event",
      type: "checkout.session.completed",
      created: 1_720_000_100,
      data: {
        object: {
          id: "cs_admin",
          object: "checkout.session",
          mode: "subscription",
          client_reference_id: created.id,
          customer: "cus_admin",
          subscription: "sub_admin",
          metadata: { user_id: created.id, gold_seal: "0", comp_plan: "free" },
        },
      },
    },
    {
      id: "evt_admin_created",
      object: "event",
      type: "customer.subscription.created",
      created: 1_720_000_200,
      data: { object: { ...subscription({ id: "sub_admin", userId: created.id, price: PLUS, status: "active" }), customer: "cus_admin", metadata: { user_id: created.id, grant_seal: "1", gold_seal: "0", comp_plan: "" } } },
    },
    {
      id: "evt_admin_updated",
      object: "event",
      type: "customer.subscription.updated",
      created: 1_720_000_300,
      data: { object: { ...subscription({ id: "sub_admin", userId: created.id, price: PRO, status: "active" }), customer: "cus_admin" } },
    },
    {
      id: "evt_admin_deleted",
      object: "event",
      type: "customer.subscription.deleted",
      created: 1_720_000_400,
      data: { object: { ...subscription({ id: "sub_admin", userId: created.id, price: PLUS, status: "canceled" }), customer: "cus_admin" } },
    },
    {
      id: "evt_admin_failed",
      object: "event",
      type: "invoice.payment_failed",
      created: 1_720_000_500,
      data: { object: { id: "in_admin", object: "invoice", customer: "cus_admin", subscription: "sub_admin", metadata: { user_id: created.id, gold_seal: "0" } } },
    },
  ];
  for (const event of events) {
    const response = await postWebhook(event);
    assert.equal(response.status, 200, `${event.type} ${JSON.stringify(response.json)}`);
    const next = await adminApi.fetch("/api/bootstrap");
    assert.equal(next.json.self.plan.id, "premium", event.type);
    assert.equal(next.json.self.plan.characters, 20_000, event.type);
    assert.equal(next.json.self.plan.complimentary, true, event.type);
    assert.equal(next.json.self.sealGold, true, event.type);
    assert.equal(next.json.self.seal, false, event.type);
    const row = await one("SELECT comp_plan, gold_seal, is_admin FROM users WHERE id = ?", [created.id]);
    assert.equal(row.comp_plan, "premium", event.type);
    assert.equal(Number(row.gold_seal), 1, event.type);
    assert.equal(Number(row.is_admin), 1, event.type);
  }
  assert.equal((await adminApi.fetch("/api/posts", { method: "POST", body: { text: "b".repeat(20_000) } })).status, 201);
  assert.equal((await adminApi.fetch("/api/posts", { method: "POST", body: { text: "b".repeat(20_001) } })).status, 400);
  assert.equal((await one("SELECT comp_plan FROM users WHERE id = ?", [member.id])).comp_plan, null);
  assert.equal(Number((await one("SELECT gold_seal AS n FROM users WHERE id = ?", [member.id])).n), 0);

  const plusEvent = await postWebhook({
    id: "evt_member_plus",
    object: "event",
    type: "customer.subscription.updated",
    created: 1_720_000_600,
    data: { object: { ...subscription({ id: "sub_member", userId: member.id, price: PLUS, status: "active" }), customer: "cus_member" } },
  });
  assert.equal(plusEvent.status, 200, JSON.stringify(plusEvent.json));
  const plusHome = await memberApi.fetch("/api/bootstrap");
  assert.equal(plusHome.json.self.plan.id, "plus");
  assert.equal(plusHome.json.self.plan.characters, 500);
  assert.equal(plusHome.json.self.plan.complimentary, false);
  assert.equal(plusHome.json.self.sealGold, false);
  assert.equal((await memberApi.fetch("/api/posts", { method: "POST", body: { text: "p".repeat(500) } })).status, 201);
  assert.equal((await memberApi.fetch("/api/posts", { method: "POST", body: { text: "p".repeat(501) } })).status, 400);

  const proEvent = await postWebhook({
    id: "evt_member_pro",
    object: "event",
    type: "customer.subscription.updated",
    created: 1_720_000_700,
    data: { object: { ...subscription({ id: "sub_member", userId: member.id, price: PRO, status: "active" }), customer: "cus_member" } },
  });
  assert.equal(proEvent.status, 200, JSON.stringify(proEvent.json));
  assert.equal((await memberApi.fetch("/api/bootstrap")).json.self.plan.characters, 10_000);
  assert.equal((await memberApi.fetch("/api/posts", { method: "POST", body: { text: "r".repeat(10_000) } })).status, 201);
  assert.equal((await memberApi.fetch("/api/posts", { method: "POST", body: { text: "r".repeat(10_001) } })).status, 400);

  const premiumEvent = await postWebhook({
    id: "evt_member_premium",
    object: "event",
    type: "customer.subscription.updated",
    created: 1_720_000_800,
    data: { object: { ...subscription({ id: "sub_member", userId: member.id, price: PREMIUM, status: "trialing" }), customer: "cus_member" } },
  });
  assert.equal(premiumEvent.status, 200, JSON.stringify(premiumEvent.json));
  assert.equal((await memberApi.fetch("/api/bootstrap")).json.self.plan.characters, 20_000);
  assert.equal((await memberApi.fetch("/api/posts", { method: "POST", body: { text: "s".repeat(20_000) } })).status, 201);
  assert.equal((await memberApi.fetch("/api/posts", { method: "POST", body: { text: "s".repeat(20_001) } })).status, 400);

  const ended = await postWebhook({
    id: "evt_member_ended",
    object: "event",
    type: "customer.subscription.deleted",
    created: 1_720_000_900,
    data: { object: { ...subscription({ id: "sub_member", userId: member.id, price: PREMIUM, status: "canceled" }), customer: "cus_member" } },
  });
  assert.equal(ended.status, 200, JSON.stringify(ended.json));
  const afterEnd = await memberApi.fetch("/api/bootstrap");
  assert.equal(afterEnd.json.self.plan.characters, 140);
  assert.equal(afterEnd.json.self.sealGold, false);
  assert.equal((await memberApi.fetch("/api/posts", { method: "POST", body: { text: "t".repeat(141) } })).status, 400);

  const still = await adminApi.fetch("/api/bootstrap");
  assert.equal(still.json.self.plan.characters, 20_000);
  assert.equal(still.json.self.sealGold, true);
  assert.equal(still.json.self.seal, false);
  assert.equal(Number((await one("SELECT gold_seal AS n FROM users WHERE id = ?", [created.id])).n), 1);
  assert.equal(Number((await one("SELECT gold_seal AS n FROM users WHERE id = ?", [member.id])).n), 0);
  assert.equal(Number((await one("SELECT gold_seal AS n FROM users WHERE id = ?", [flaggedId])).n), 0);
  assert.equal((await one("SELECT comp_plan FROM users WHERE id = ?", [flaggedId])).comp_plan, null);
});
