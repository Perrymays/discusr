import Stripe from "stripe";
import { complimentaryPlan } from "../src/plans.js";
import { config } from "./config.js";
import { one, q, transaction } from "./db.js";
import { HttpError } from "./http.js";

const INTEGRATION_ID = "discusr-subscribe-hwqmkxpl";
const OPEN_SUBSCRIPTION = new Set(["active", "trialing", "past_due", "unpaid", "incomplete", "paused"]);
export const WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.payment_failed",
];
const HANDLED = new Set(WEBHOOK_EVENTS);

let stripeClient = null;
let stripeOverride = null;
let verifier = null;

export function stripeEnabled() {
  return Boolean(config.stripeSecretKey);
}

export function setStripeClientForTests(client) {
  stripeOverride = client;
  stripeClient = null;
}

export function getStripe() {
  if (!stripeEnabled()) return null;
  if (stripeOverride) return stripeOverride;
  if (!stripeClient) {
    stripeClient = new Stripe(config.stripeSecretKey, {
      appInfo: { name: "Discusr", url: "https://discusr.com" },
    });
  }
  return stripeClient;
}

export function billingReturnBase({ isProd = config.isProd, appUrl = config.appUrl } = {}) {
  if (isProd) return "https://discusr.com";
  return String(appUrl || "http://localhost:5173").replace(/\/$/, "");
}

export function tierForPrice(priceId) {
  if (priceId && priceId === config.stripePricePlus) return "plus";
  if (priceId && priceId === config.stripePricePro) return "pro";
  if (priceId && priceId === config.stripePricePremium) return "premium";
  return "";
}

function priceForPlan(planId) {
  if (planId === "plus") return config.stripePricePlus;
  if (planId === "pro") return config.stripePricePro;
  if (planId === "premium") return config.stripePricePremium;
  return "";
}

function idOf(value) {
  if (!value) return "";
  if (typeof value === "string") return value;
  return value.id || "";
}

function priceIdOf(subscription) {
  const price = subscription?.items?.data?.[0]?.price;
  if (!price) return "";
  return typeof price === "string" ? price : price.id || "";
}

function periodEndOf(subscription) {
  const item = subscription?.items?.data?.[0];
  const unix = Number(item?.current_period_end ?? subscription?.current_period_end);
  if (!Number.isFinite(unix) || unix <= 0) return null;
  return new Date(unix * 1000).toISOString();
}

function fieldsFromSubscription(subscription) {
  return {
    customerId: idOf(subscription?.customer),
    subscriptionId: subscription?.id || "",
    status: String(subscription?.status || ""),
    tier: tierForPrice(priceIdOf(subscription)),
    periodEnd: periodEndOf(subscription),
    userId: String(subscription?.metadata?.user_id || ""),
  };
}

function assertStripeUrl(url, host) {
  let parsed;
  try {
    parsed = new URL(String(url || ""));
  } catch {
    throw new HttpError(502, "Stripe didn't return a page to open.");
  }
  if (parsed.protocol !== "https:" || parsed.hostname !== host) {
    throw new HttpError(502, "Stripe didn't return a page to open.");
  }
  return parsed.toString();
}

function stripeResources(stripe) {
  return stripe?.v1 || stripe;
}

async function ensureCustomer(user) {
  if (user.stripe_customer_id) return user.stripe_customer_id;
  const stripe = getStripe();
  let customer;
  try {
    customer = await stripeResources(stripe).customers.create({
      email: user.email,
      name: user.name,
      metadata: { user_id: user.id },
    }, { idempotencyKey: `discusr-customer-${user.id}` });
  } catch (error) {
    console.error(`[stripe] customer failed: ${error.message}`);
    throw new HttpError(502, "Stripe couldn't start checkout. Try again in a moment.");
  }
  await q(
    "UPDATE users SET stripe_customer_id = ? WHERE id = ? AND (stripe_customer_id IS NULL OR stripe_customer_id = '')",
    [customer.id, user.id],
  );
  const saved = await one("SELECT stripe_customer_id FROM users WHERE id = ?", [user.id]);
  return saved?.stripe_customer_id || customer.id;
}

export async function createPortalSession(user) {
  if (!stripeEnabled()) throw new HttpError(503, "Subscriptions aren't open yet.");
  if (complimentaryPlan(user) && !user.stripe_customer_id) {
    throw new HttpError(400, "Your plan is complimentary. There's no subscription to manage.");
  }
  if (!user.stripe_customer_id) throw new HttpError(400, "You don't have a subscription to manage.");
  const stripe = getStripe();
  let session;
  try {
    session = await stripeResources(stripe).billingPortal.sessions.create({
      customer: user.stripe_customer_id,
      return_url: `${billingReturnBase()}/settings`,
    });
  } catch (error) {
    console.error(`[stripe] portal failed: ${error.message}`);
    throw new HttpError(502, "Stripe couldn't open subscription management. Try again in a moment.");
  }
  return { url: assertStripeUrl(session.url, "billing.stripe.com") };
}

export async function createCheckoutSession(user, planId) {
  if (!stripeEnabled()) throw new HttpError(503, "Subscriptions aren't open yet.");
  if (complimentaryPlan(user)) {
    throw new HttpError(400, "Your plan is complimentary. There's nothing to subscribe to.");
  }
  const priceId = priceForPlan(String(planId || ""));
  if (!priceId) throw new HttpError(400, "Choose Plus, Pro, or Premium.");
  if (user.stripe_customer_id && OPEN_SUBSCRIPTION.has(String(user.stripe_status || ""))) {
    return createPortalSession(user);
  }
  const customerId = await ensureCustomer(user);
  const stripe = getStripe();
  const base = billingReturnBase();
  let session;
  try {
    session = await stripeResources(stripe).checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: user.id,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${base}/pricing?notice=subscribed`,
      cancel_url: `${base}/pricing?notice=canceled`,
      integration_identifier: INTEGRATION_ID,
      metadata: { user_id: user.id },
      subscription_data: { metadata: { user_id: user.id } },
    });
  } catch (error) {
    console.error(`[stripe] checkout failed: ${error.message}`);
    throw new HttpError(502, "Stripe couldn't start checkout. Try again in a moment.");
  }
  return { url: assertStripeUrl(session.url, "checkout.stripe.com") };
}

async function loadSubscription(ref) {
  if (!ref) return null;
  if (typeof ref === "object") return ref;
  const stripe = getStripe();
  if (!stripe) return null;
  return stripeResources(stripe).subscriptions.retrieve(ref);
}

function invoiceSubscriptionRef(invoice) {
  return invoice?.subscription
    || invoice?.parent?.subscription_details?.subscription
    || null;
}

async function changeForEvent(event) {
  if (event.type === "checkout.session.completed") {
    const session = event.data?.object || {};
    if (session.mode && session.mode !== "subscription") return null;
    let subscription = null;
    try {
      subscription = await loadSubscription(session.subscription);
    } catch (error) {
      console.error(`[stripe] subscription retrieve failed: ${error.message}`);
      throw error;
    }
    const fields = subscription ? fieldsFromSubscription(subscription) : {};
    return {
      mode: subscription ? "subscription" : "link",
      userId: String(session.client_reference_id || session.metadata?.user_id || fields.userId || ""),
      customerId: idOf(session.customer) || fields.customerId || "",
      subscriptionId: fields.subscriptionId || idOf(session.subscription),
      status: fields.status || "",
      tier: fields.tier || "",
      periodEnd: fields.periodEnd || null,
    };
  }
  if (
    event.type === "customer.subscription.created"
    || event.type === "customer.subscription.updated"
    || event.type === "customer.subscription.deleted"
  ) {
    const fields = fieldsFromSubscription(event.data?.object || {});
    return { mode: "subscription", ...fields };
  }
  if (event.type === "invoice.payment_failed") {
    const invoice = event.data?.object || {};
    const ref = invoiceSubscriptionRef(invoice);
    let subscription = null;
    if (ref && typeof ref === "object") subscription = ref;
    else if (ref) {
      try {
        subscription = await loadSubscription(ref);
      } catch (error) {
        console.error(`[stripe] invoice subscription retrieve failed: ${error.message}`);
      }
    }
    const fields = subscription ? fieldsFromSubscription(subscription) : {};
    const retrieved = fields.status;
    const status = retrieved && retrieved !== "active" && retrieved !== "trialing" ? retrieved : "past_due";
    return {
      mode: "payment_failed",
      userId: fields.userId || String(invoice.metadata?.user_id || ""),
      customerId: idOf(invoice.customer) || fields.customerId || "",
      subscriptionId: fields.subscriptionId || idOf(ref),
      status,
    };
  }
  return null;
}

async function findUser(change) {
  if (change.userId) {
    const byId = await one("SELECT * FROM users WHERE id = ?", [change.userId]);
    if (byId) return byId;
  }
  if (change.customerId) {
    const byCustomer = await one("SELECT * FROM users WHERE stripe_customer_id = ?", [change.customerId]);
    if (byCustomer) return byCustomer;
  }
  if (change.subscriptionId) {
    const bySub = await one("SELECT * FROM users WHERE stripe_subscription_id = ?", [change.subscriptionId]);
    if (bySub) return bySub;
  }
  return null;
}

async function applyChange(change, event) {
  const user = await findUser(change);
  // Stripe columns only. comp_plan, gold_seal, and is_admin are never written here.
  if (!user) {
    console.warn(`[stripe] ${event.type} ${event.id} matched no account`);
    return;
  }
  const incoming = Number(event.created || 0);
  const previous = Number(user.stripe_event_created || 0);
  if (previous && incoming && incoming < previous) return;
  const stamp = incoming ? String(incoming) : String(previous || "");
  if (change.mode === "payment_failed") {
    await q(
      `UPDATE users SET stripe_status = ?, stripe_customer_id = COALESCE(?, stripe_customer_id),
       stripe_subscription_id = COALESCE(?, stripe_subscription_id), stripe_event_created = ? WHERE id = ?`,
      [change.status || "past_due", change.customerId || null, change.subscriptionId || null, stamp, user.id],
    );
    return;
  }
  if (change.mode === "link") {
    await q(
      `UPDATE users SET stripe_customer_id = COALESCE(?, stripe_customer_id),
       stripe_subscription_id = COALESCE(?, stripe_subscription_id), stripe_event_created = ? WHERE id = ?`,
      [change.customerId || null, change.subscriptionId || null, stamp, user.id],
    );
    return;
  }
  await q(
    `UPDATE users SET stripe_customer_id = COALESCE(?, stripe_customer_id), stripe_subscription_id = ?,
     stripe_status = ?, stripe_tier = ?, stripe_current_period_end = ?, stripe_event_created = ? WHERE id = ?`,
    [
      change.customerId || null,
      change.subscriptionId || null,
      change.status || null,
      change.tier || null,
      change.periodEnd,
      stamp,
      user.id,
    ],
  );
}

function isUniqueError(error) {
  return error?.code === "23505" || /unique|duplicate/i.test(String(error?.message || error));
}

export async function handleStripeEvent(event) {
  if (!event?.id || !HANDLED.has(event.type)) return { ignored: true };
  const change = await changeForEvent(event);
  if (!change) return { ignored: true };
  try {
    return await transaction(async () => {
      const existing = await one("SELECT id FROM stripe_events WHERE id = ?", [event.id]);
      if (existing) return { duplicate: true };
      await applyChange(change, event);
      await q(
        "INSERT INTO stripe_events (id, type, received_at) VALUES (?, ?, ?)",
        [event.id, event.type, new Date().toISOString()],
      );
      return { ok: true };
    });
  } catch (error) {
    if (isUniqueError(error)) return { duplicate: true };
    throw error;
  }
}

function signatureClient() {
  const live = getStripe();
  if (live?.webhooks?.constructEventAsync) return live;
  if (!verifier) verifier = new Stripe("sk_test_webhook_verifier_only");
  return verifier;
}

export async function receiveStripeWebhook(req, res) {
  if (!config.stripeWebhookSecret) {
    res.status(400).json({ error: "Webhook is not configured." });
    return;
  }
  const signature = req.headers["stripe-signature"];
  if (!signature || !Buffer.isBuffer(req.body)) {
    res.status(400).json({ error: "Invalid webhook." });
    return;
  }
  let event;
  try {
    event = await signatureClient().webhooks.constructEventAsync(req.body, signature, config.stripeWebhookSecret);
  } catch (error) {
    console.error(`[stripe] signature rejected: ${error.message}`);
    res.status(400).json({ error: "Invalid webhook signature." });
    return;
  }
  try {
    await handleStripeEvent(event);
    res.json({ received: true });
  } catch (error) {
    console.error(`[stripe] ${event.type} ${event.id} failed: ${error.message}`);
    res.status(500).json({ error: "Webhook failed." });
  }
}
