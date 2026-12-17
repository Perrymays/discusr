export const FREE_CHAR_LIMIT = 140;

export const POST_PLANS = [
  { id: "free", name: "Free", characters: FREE_CHAR_LIMIT, price: "$0", cadence: "", paid: false, eyebrow: "Free" },
  { id: "plus", name: "Plus", characters: 500, price: "$2.99", cadence: "per month", paid: true, eyebrow: "Plus" },
  { id: "pro", name: "Pro", characters: 10_000, price: "$9.99", cadence: "per month", paid: true, eyebrow: "Pro" },
  { id: "premium", name: "Premium", characters: 20_000, price: "$19.99", cadence: "per month", paid: true, eyebrow: "Premium", top: true },
];

const BY_ID = new Map(POST_PLANS.map((plan) => [plan.id, plan]));
const ENTITLED = new Set(["active", "trialing"]);
const SUBSCRIBER = new Set(["active", "trialing", "past_due", "unpaid", "incomplete", "paused"]);

function paidPlan(id) {
  const plan = BY_ID.get(String(id || "").trim().toLowerCase());
  if (!plan || !plan.paid) return null;
  return plan;
}

export function planById(id) {
  return BY_ID.get(id) || BY_ID.get("free");
}

export function complimentaryPlan(user) {
  return paidPlan(user?.comp_plan);
}

export function characterLimit(tier, status, compPlan) {
  const comp = paidPlan(compPlan);
  if (comp) return comp.characters;
  if (!ENTITLED.has(String(status || ""))) return FREE_CHAR_LIMIT;
  const plan = BY_ID.get(tier);
  if (!plan || plan.id === "free") return FREE_CHAR_LIMIT;
  return plan.characters;
}

export function presentPlan(user) {
  const comp = complimentaryPlan(user);
  if (comp) {
    return {
      id: comp.id,
      billingId: comp.id,
      name: comp.name,
      characters: comp.characters,
      status: "lifetime",
      currentPeriodEnd: null,
      subscriber: false,
      complimentary: true,
      lifetime: true,
    };
  }
  const status = String(user?.stripe_status || "");
  const stored = BY_ID.get(user?.stripe_tier) || null;
  const entitled = ENTITLED.has(status) && stored && stored.id !== "free";
  const named = SUBSCRIBER.has(status) && stored && stored.id !== "free" ? stored : BY_ID.get("free");
  return {
    id: entitled ? stored.id : "free",
    billingId: named.id,
    name: named.name,
    characters: entitled ? stored.characters : FREE_CHAR_LIMIT,
    status: status || null,
    currentPeriodEnd: user?.stripe_current_period_end || null,
    subscriber: Boolean(user?.stripe_customer_id) && SUBSCRIBER.has(status),
    complimentary: false,
    lifetime: false,
  };
}
