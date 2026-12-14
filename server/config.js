import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function num(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function env(name) {
  return String(process.env[name] || "").trim();
}

export const config = {
  root,
  port: num("PORT", 5173),
  host: process.env.HOST || "0.0.0.0",
  dataDir: process.env.DISCUSR_DATA_DIR || path.join(root, "data"),
  dbFile: process.env.DISCUSR_DB || path.join(root, "data", "discusr.db"),
  databaseUrl: process.env.DATABASE_URL || "",
  appUrl: (process.env.APP_URL || `http://localhost:${process.env.PORT || 5173}`).replace(/\/$/, ""),
  sessionDays: num("SESSION_DAYS", 30),
  isProd: process.env.NODE_ENV === "production",
  stripeSecretKey: env("STRIPE_SECRET_KEY"),
  stripeWebhookSecret: env("STRIPE_WEBHOOK_SECRET"),
  stripePricePlus: env("STRIPE_PRICE_PLUS") || "price_1UmDk7E4Dm0D8kUY2TAwdVQe",
  stripePricePro: env("STRIPE_PRICE_PRO") || "price_1UmDkZE4Dm0D8kUYrRfEiFxR",
  stripePricePremium: env("STRIPE_PRICE_PREMIUM") || "price_1UmDkeE4Dm0D8kUY7vRfhrlo",
};

export function isPostgres() {
  return config.databaseUrl.startsWith("postgres");
}

export function devExtras(extra) {
  if (config.isProd) return {};
  return extra;
}
