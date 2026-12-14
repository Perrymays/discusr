import { api } from "./api";

const HOSTS = new Set(["checkout.stripe.com", "billing.stripe.com"]);

export function isStripeUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

export async function openStripe(path, body) {
  const data = await api(path, { method: "POST", body });
  if (!isStripeUrl(data?.url)) {
    const error = new Error("Stripe didn't return a page to open.");
    error.status = 502;
    throw error;
  }
  window.location.assign(data.url);
  return data;
}
