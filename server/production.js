import { config } from "./config.js";
import { q, one, transaction } from "./db.js";
import { bannerFor, colorFor, initialsFor, newId, nowIso } from "./ids.js";
import { hashPassword } from "./passwords.js";

// Accounts created by server/seed.js. Their ids are short names; real sign-ups get random ids.
const SEED_USER_IDS = [
  "elena", "samuel", "grace", "david", "jonah", "fatima", "omar",
  "arjun", "linh", "maya", "noah", "harpreet", "leila", "wei", "ops",
];
const DEMO_EMAIL_DOMAIN = "@discusr.example";

function placeholders(list) {
  return list.map(() => "?").join(", ");
}

/**
 * Production only. Removes the seeded demo accounts and everything that belongs to them.
 * Content written by real accounts is kept: a real reply inside a deleted demo thread is
 * moved up so it stays reachable. Safe to run on every boot.
 */
export async function removeDemoAccounts() {
  if (!config.isProd) return { removed: 0 };
  return transaction(async () => {
    const demo = await q(
      "SELECT id, avatar_url, banner_url FROM users WHERE LOWER(email) LIKE ? OR id IN (" + placeholders(SEED_USER_IDS) + ")",
      ["%" + DEMO_EMAIL_DOMAIN, ...SEED_USER_IDS],
    );
    if (!demo.length) return { removed: 0 };
    const demoIds = demo.map((row) => row.id);
    const inDemo = placeholders(demoIds);

    // Posts by demo accounts, plus replies to them written by other demo accounts.
    const allPosts = await q("SELECT id, author_id, reply_to_id, root_id, image_url FROM posts");
    const demoSet = new Set(demoIds);
    const postById = new Map(allPosts.map((post) => [post.id, post]));
    const doomed = new Set(allPosts.filter((post) => demoSet.has(post.author_id)).map((post) => post.id));
    const survivors = allPosts.filter((post) => !doomed.has(post.id));

    // Re-attach surviving posts whose parent or root is being deleted.
    const byId = new Map(survivors.map((post) => [post.id, { ...post }]));
    const changed = new Set();
    for (const post of byId.values()) {
      if (post.reply_to_id && doomed.has(post.reply_to_id)) {
        // Walk up to the nearest surviving ancestor, if any.
        let parentId = post.reply_to_id;
        const seen = new Set();
        while (parentId && doomed.has(parentId) && !seen.has(parentId)) {
          seen.add(parentId);
          parentId = postById.get(parentId)?.reply_to_id || null;
        }
        post.reply_to_id = parentId && byId.has(parentId) ? parentId : null;
        changed.add(post.id);
      }
    }
    const rootOf = (post) => {
      let current = post;
      const seen = new Set([current.id]);
      while (current.reply_to_id && byId.has(current.reply_to_id) && !seen.has(current.reply_to_id)) {
        current = byId.get(current.reply_to_id);
        seen.add(current.id);
      }
      return current.id;
    };
    for (const post of byId.values()) {
      const root = rootOf(post);
      if (post.root_id !== root) {
        post.root_id = root;
        changed.add(post.id);
      }
    }

    const doomedIds = [...doomed];
    const imageKeys = [];
    const uploadKey = (url) => {
      const match = /^\/uploads\/((?:avatar|banner|post)\/[A-Za-z0-9_-]+\.(?:png|jpe?g|webp))$/.exec(String(url || ""));
      return match ? match[1] : null;
    };
    for (const post of allPosts) {
      if (!doomed.has(post.id)) continue;
      const key = uploadKey(post.image_url);
      if (key) imageKeys.push(key);
    }
    for (const row of demo) {
      for (const url of [row.avatar_url, row.banner_url]) {
        const key = uploadKey(url);
        if (key) imageKeys.push(key);
      }
    }
    if (imageKeys.length) {
      await q("DELETE FROM images WHERE key IN (" + placeholders(imageKeys) + ")", imageKeys);
    }
    if (doomedIds.length) {
      const inDoomed = placeholders(doomedIds);
      await q("DELETE FROM boosts WHERE post_id IN (" + inDoomed + ")", doomedIds);
      await q("UPDATE users SET pinned_post_id = NULL WHERE pinned_post_id IN (" + inDoomed + ")", doomedIds);
      await q("DELETE FROM reactions WHERE post_id IN (" + inDoomed + ")", doomedIds);
      await q("DELETE FROM notifications WHERE post_id IN (" + inDoomed + ")", doomedIds);
      await q("DELETE FROM posts WHERE id IN (" + inDoomed + ")", doomedIds);
    }
    for (const id of changed) {
      const post = byId.get(id);
      await q("UPDATE posts SET reply_to_id = ?, root_id = ? WHERE id = ?", [post.reply_to_id, post.root_id, id]);
    }

    // Conversations that include a demo account.
    const convRows = await q(
      "SELECT DISTINCT conversation_id AS id FROM conversation_members WHERE user_id IN (" + inDemo + ")",
      demoIds,
    );
    const convIds = convRows.map((row) => row.id);
    if (convIds.length) {
      const inConv = placeholders(convIds);
      await q("DELETE FROM messages WHERE conversation_id IN (" + inConv + ")", convIds);
      await q("DELETE FROM conversation_members WHERE conversation_id IN (" + inConv + ")", convIds);
      await q("DELETE FROM conversations WHERE id IN (" + inConv + ")", convIds);
    }
    await q("DELETE FROM messages WHERE sender_id IN (" + inDemo + ")", demoIds);

    await q("DELETE FROM reactions WHERE user_id IN (" + inDemo + ")", demoIds);
    await q("DELETE FROM boosts WHERE user_id IN (" + inDemo + ")", demoIds);
    await q("UPDATE users SET pinned_post_id = NULL WHERE pinned_post_id IN (SELECT id FROM posts WHERE author_id IN (" + inDemo + "))", demoIds);
    await q("DELETE FROM follows WHERE follower_id IN (" + inDemo + ") OR followee_id IN (" + inDemo + ")", [...demoIds, ...demoIds]);
    await q("DELETE FROM notifications WHERE user_id IN (" + inDemo + ")", demoIds);
    await q("UPDATE notifications SET actor_id = NULL WHERE actor_id IN (" + inDemo + ")", demoIds);
    await q("DELETE FROM sessions WHERE user_id IN (" + inDemo + ")", demoIds);
    await q("DELETE FROM email_tokens WHERE user_id IN (" + inDemo + ")", demoIds);
    await q("DELETE FROM strikes WHERE user_id IN (" + inDemo + ")", demoIds);
    await q("DELETE FROM appeals WHERE user_id IN (" + inDemo + ")", demoIds);
    await q("DELETE FROM safety_reports WHERE user_id IN (" + inDemo + ")", demoIds);
    await q("DELETE FROM photo_reviews WHERE user_id IN (" + inDemo + ")", demoIds);
    await q("DELETE FROM account_events WHERE user_id IN (" + inDemo + ")", demoIds);
    await q("UPDATE account_events SET actor_id = NULL WHERE actor_id IN (" + inDemo + ")", demoIds);
    await q("DELETE FROM users WHERE id IN (" + inDemo + ")", demoIds);

    console.log("Removed " + demoIds.length + " demo account(s) and " + doomedIds.length + " demo post(s).");
    return { removed: demoIds.length, posts: doomedIds.length, images: demo.flatMap((row) => [row.avatar_url, row.banner_url]).filter(Boolean) };
  });
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ADMIN_NAME = "Discusr Admin";
const ADMIN_HANDLES = ["discusr", "discusr_admin", "discusr_ops"];
export const GOLD_AVATAR_URL = "/seal-gold.png";

function keepUploadedAvatar(url) {
  if (!url) return false;
  if (url === GOLD_AVATAR_URL || url === "/seal-gold.svg") return false;
  return true;
}

async function freeHandle() {
  for (const handle of ADMIN_HANDLES) {
    const taken = await one("SELECT id FROM users WHERE handle = ?", [handle]);
    if (!taken) return handle;
  }
  return "admin_" + newId().slice(0, 10).toLowerCase().replace(/[^a-z0-9_]/g, "x");
}

/**
 * Creates or updates the private admin from ADMIN_EMAIL and ADMIN_PASSWORD.
 * Does nothing when either is missing. Never logs the password.
 */
export async function bootstrapAdmin() {
  const email = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || "");
  if (!email && !password) return { admin: false };
  if (!email || !password) {
    console.warn("Admin bootstrap skipped: set both ADMIN_EMAIL and ADMIN_PASSWORD.");
    return { admin: false };
  }
  if (!EMAIL.test(email) || email.length > 200) {
    console.warn("Admin bootstrap skipped: ADMIN_EMAIL is not a valid email address.");
    return { admin: false };
  }
  if (password.length < 8 || password.length > 200) {
    console.warn("Admin bootstrap skipped: ADMIN_PASSWORD must be 8 to 200 characters.");
    return { admin: false };
  }
  if (email.endsWith(DEMO_EMAIL_DOMAIN)) {
    console.warn("Admin bootstrap skipped: ADMIN_EMAIL must not use the demo domain.");
    return { admin: false };
  }

  const existing = await one("SELECT * FROM users WHERE email = ?", [email]);
  const passwordHash = await hashPassword(password);
  const stamped = nowIso();
  if (existing) {
    const avatar = keepUploadedAvatar(existing.avatar_url) ? existing.avatar_url : GOLD_AVATAR_URL;
    await q(
      "UPDATE users SET password_hash = ?, is_admin = 1, gold_seal = 1, listed = 0, status = 'active', name = ?, avatar_url = ?, email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?",
      [passwordHash, ADMIN_NAME, avatar, stamped, existing.id],
    );
    const owner = await one("SELECT id FROM users WHERE handle = 'discusr'");
    if (!owner || owner.id === existing.id) {
      await q("UPDATE users SET handle = 'discusr' WHERE id = ?", [existing.id]);
    }
    await q("UPDATE users SET gold_seal = 0 WHERE id != ?", [existing.id]);
    console.log("Admin account updated from ADMIN_EMAIL.");
    return { admin: true, id: existing.id, created: false };
  }
  const id = newId();
  const handle = await freeHandle();
  await q(
    "INSERT INTO users (" +
      "id, email, handle, name, password_hash, bio, location, website, worldview, tradition, " +
      "show_faith_tag, color, initials, banner, avatar_url, created_at, email_verified_at, status, status_note, is_admin, listed, gold_seal" +
    ") VALUES (?, ?, ?, ?, ?, '', '', '', '', '', 0, ?, ?, ?, ?, ?, ?, 'active', '', 1, 0, 1)",
    [id, email, handle, ADMIN_NAME, passwordHash, colorFor(handle), initialsFor(ADMIN_NAME), bannerFor(handle), GOLD_AVATAR_URL, stamped, stamped],
  );
  await q("UPDATE users SET gold_seal = 0 WHERE id != ?", [id]);
  console.log("Admin account created from ADMIN_EMAIL (@" + handle + ").");
  return { admin: true, id, created: true };
}

export async function prepareProduction() {
  if (config.isProd) await removeDemoAccounts();
  await bootstrapAdmin();
}
