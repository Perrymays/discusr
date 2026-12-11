import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function num(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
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
};

export function isPostgres() {
  return config.databaseUrl.startsWith("postgres");
}

export function devExtras(extra) {
  if (config.isProd) return {};
  return extra;
}
