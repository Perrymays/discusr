import { config } from "./config.js";
import { q, one } from "./db.js";
import { newToken, nowIso, sha256 } from "./ids.js";

const COOKIE = "discusr_session";

export function readCookie(req, name) {
  const header = req.headers.cookie || "";
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) return decodeURIComponent(part.slice(index + 1).trim());
  }
  return "";
}

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: config.isProd,
    path: "/",
    maxAge: config.sessionDays * 24 * 60 * 60 * 1000,
  };
}

export async function currentUser(req) {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  const session = await one("SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?", [sha256(token), nowIso()]);
  if (!session) return null;
  return one("SELECT * FROM users WHERE id = ?", [session.user_id]);
}

export async function createSession(res, userId) {
  const token = newToken();
  const created = nowIso();
  const expires = new Date(Date.now() + config.sessionDays * 86400000).toISOString();
  await q(
    "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
    [sha256(token), userId, expires, created],
  );
  res.cookie(COOKIE, token, cookieOptions());
}

export async function destroySession(req, res) {
  const token = readCookie(req, COOKIE);
  if (token) await q("DELETE FROM sessions WHERE token_hash = ?", [sha256(token)]);
  res.clearCookie(COOKIE, { path: "/", httpOnly: true, sameSite: "lax", secure: config.isProd });
}

export async function destroyUserSessions(userId) {
  await q("DELETE FROM sessions WHERE user_id = ?", [userId]);
}

export async function issueEmailToken(userId, purpose, hours) {
  const token = newToken();
  const expires = new Date(Date.now() + hours * 3600000).toISOString();
  await q(
    "INSERT INTO email_tokens (token_hash, user_id, purpose, expires_at) VALUES (?, ?, ?, ?)",
    [sha256(token), userId, purpose, expires],
  );
  return token;
}

export async function consumeEmailToken(token, purpose) {
  const row = await one(
    "SELECT * FROM email_tokens WHERE token_hash = ? AND purpose = ? AND used_at IS NULL AND expires_at > ?",
    [sha256(String(token || "")), purpose, nowIso()],
  );
  if (!row) return null;
  await q("UPDATE email_tokens SET used_at = ? WHERE token_hash = ?", [nowIso(), row.token_hash]);
  return row;
}
