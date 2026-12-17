import { Router } from "express";
import { createCheckoutSession, createPortalSession, stripeEnabled } from "./billing.js";
import { config, devExtras, isPostgres } from "./config.js";
import { one, q, transaction } from "./db.js";
import { applyDecision } from "./enforce.js";
import { notify } from "./enforce.js";
import { HttpError, assertSameOrigin, asyncRoute, clientIp, rateLimit } from "./http.js";
import { bannerFor, colorFor, initialsFor, newId, nowIso, sha256 } from "./ids.js";
import { sendMail } from "./mail.js";
import { captureAvatarReview, evaluateAvatar, evaluateModeration, moderationWillUseModel, PENDING_PHOTO_MESSAGE, PHOTO_REJECTION } from "./moderate.js";
import { FREE_WORD_LIMIT, countChars, countWords, hasProfanity } from "../src/moderation.js";
import { FREE_CHAR_LIMIT, characterLimit } from "../src/plans.js";
import { FAITH_TAGS } from "../src/faith.js";
import { isPlatformAdmin, isReservedIdentity, RESERVED_NAME_MESSAGE } from "./names.js";
import { hashPassword, verifyPassword } from "./passwords.js";
import { ACCOUNT_STATUSES, INVESTIGATION_OUTCOMES, mainBelief, needsCitation, permissionsFor, policy, resolvesStrikes, traditionFromWorldview } from "./policy.js";
import { bootstrapFor, presentFollowState, presentOnePost, presentUserById, searchContent } from "./serialize.js";
import { consumeEmailToken, createSession, currentUser, destroySession, destroyUserSessions, issueEmailToken } from "./session.js";
import { storageMode, storeImage } from "./storage.js";

export const api = Router();

api.use((req, res, next) => {
  if (["POST", "PATCH", "PUT", "DELETE"].includes(req.method)) {
    try {
      assertSameOrigin(req);
    } catch (error) {
      next(error);
      return;
    }
  }
  next();
});

function requireFields(body) {
  return body && typeof body === "object" ? body : {};
}

function citedViolation(user) {
  return String(user?.status_note || "").trim();
}

function deactivatedMessage(user) {
  const cited = citedViolation(user);
  if (cited) return `This account is deactivated because of an egregious or habitual violation: ${cited}`;
  return "This account is deactivated.";
}

function restrictedMessage(user) {
  const cited = citedViolation(user);
  if (cited) return `This account is restricted because of a cited violation: ${cited}`;
  return "This account is restricted from that action.";
}

function reviewNotice(status, citation) {
  if (status === "reinstated") return "Your account is reinstated. The investigation found no violation.";
  if (status === "restricted") return `Your account is restricted because of a cited violation: ${citation}`;
  if (status === "deactivated") return `Your account is deactivated because of an egregious or habitual violation. The violations are cited: ${citation}`;
  if (status === "suspended") return `Your account is suspended pending investigation. ${INVESTIGATION_OUTCOMES} You can appeal.`;
  if (citation) return `Your account is active. ${citation}`;
  return "Your account is active.";
}

async function requireUser(req) {
  const user = await currentUser(req);
  if (!user) throw new HttpError(401, "Log in to continue.");
  if (user.status === "deactivated") throw new HttpError(403, deactivatedMessage(user));
  return user;
}

function isDiscusrAdmin(user) {
  return Number(user?.is_admin) === 1 && Number(user?.gold_seal) === 1;
}

function cleanPostText(value) {
  return String(value || "").replace(/\u0000/g, "").trim();
}

function assertPostLength(user, text) {
  if (!text) throw new HttpError(400, "Write something first.");
  const limit = characterLimit(user?.stripe_tier, user?.stripe_status, user?.comp_plan);
  if (countChars(text) > limit) {
    throw new HttpError(400, `Posts stop at ${limit.toLocaleString("en-US")} characters.`);
  }
  if (limit === FREE_CHAR_LIMIT && countWords(text) > FREE_WORD_LIMIT) {
    throw new HttpError(400, `Free posts stop at ${FREE_WORD_LIMIT} words.`);
  }
}

function assertCan(user, key) {
  const permissions = permissionsFor(user);
  if (permissions[key]) return;
  if (permissions.needsVerification) throw new HttpError(403, "Verify your email before you can do that.");
  if (user.status === "suspended") throw new HttpError(403, "Your account is suspended pending investigation.");
  if (user.status === "restricted") throw new HttpError(403, restrictedMessage(user));
  throw new HttpError(403, "You can't do that.");
}

async function rejectIfBlocked(user, decision, source) {
  const result = await applyDecision(user, decision, source);
  if (!result) return;
  throw new HttpError(422, decision.reason, result);
}

const HANDLE = /^[a-z0-9_]{2,20}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HANDLE_BLOCKED = new Set(["everyone", "null", "undefined"]);

function cleanWorldview(value) {
  const worldview = String(value || "").trim();
  if (!worldview) return "";
  if (!FAITH_TAGS.includes(worldview)) throw new HttpError(400, "Choose a faith tag from the list.");
  return worldview;
}

function assertPublicIdentity(value, user) {
  if (!isReservedIdentity(value) || isPlatformAdmin(user)) return;
  throw new HttpError(400, RESERVED_NAME_MESSAGE);
}

function cleanWebsite(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let url;
  try {
    url = new URL(withProtocol);
  } catch {
    throw new HttpError(400, "Enter a valid website.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new HttpError(400, "Enter a valid website.");
  if (url.username || url.password) throw new HttpError(400, "Enter a valid website.");
  return url.toString().slice(0, 200);
}

async function resolveImage(current, next, kind) {
  if (next === undefined) return current || null;
  if (next === null || next === "") return null;
  if (typeof next !== "string") throw new HttpError(400, "That image could not be read.");
  if (next.startsWith("data:")) {
    const stored = await storeImage({ dataUrl: next, kind });
    return stored.url;
  }
  if (next === current) return current || null;
  throw new HttpError(400, "Upload the image again.");
}

api.get("/health", asyncRoute(async (req, res) => {
  res.json({
    ok: true,
    database: isPostgres() ? "postgres" : "sqlite",
    storage: storageMode(),
    moderation: process.env.MODERATION_API_KEY ? "model" : "deterministic",
    billing: stripeEnabled(),
  });
}));

api.get("/bootstrap", asyncRoute(async (req, res) => {
  res.json(await bootstrapFor(await currentUser(req)));
}));

api.get("/search", asyncRoute(async (req, res) => {
  const user = await currentUser(req);
  res.json(await searchContent(user?.status === "deactivated" ? null : user, req.query.q || ""));
}));

api.post("/auth/signup", asyncRoute(async (req, res) => {
  if (!rateLimit(`signup:${clientIp(req)}`, 8, 60 * 60 * 1000)) throw new HttpError(429, "Too many attempts. Try again later.");
  const body = requireFields(req.body);
  const name = String(body.name || "").trim();
  const handle = String(body.handle || "").trim().replace(/^@/, "").toLowerCase();
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const worldview = cleanWorldview(body.worldview);
  if (name.length < 1 || name.length > 50) throw new HttpError(400, "Enter a name, up to 50 characters.");
  if (!HANDLE.test(handle)) throw new HttpError(400, "Handles use 2–20 letters, numbers, or underscores.");
  if (HANDLE_BLOCKED.has(handle) || isReservedIdentity(handle) || isReservedIdentity(name)) {
    throw new HttpError(400, RESERVED_NAME_MESSAGE);
  }
  if (hasProfanity(name) || hasProfanity(handle)) throw new HttpError(400, "Curse words aren't allowed in a name.");
  if (!EMAIL.test(email) || email.length > 200) throw new HttpError(400, "Enter a valid email.");
  if (password.length < 8 || password.length > 200) throw new HttpError(400, "Use a password of at least 8 characters.");
  if (body.ageConfirmed !== true) {
    throw new HttpError(400, "Confirm that you are at least 16 years old and agree to the Community Rules.");
  }
  const taken = await one("SELECT id, email, handle FROM users WHERE email = ? OR handle = ?", [email, handle]);
  if (taken?.email === email) throw new HttpError(409, "An account already uses that email.");
  if (taken) throw new HttpError(409, "That handle is taken.");
  const id = newId();
  const created = nowIso();
  await q(
    `INSERT INTO users (
      id, email, handle, name, password_hash, bio, location, website, worldview, tradition,
      show_faith_tag, color, initials, banner, created_at, status, status_note, is_admin, listed, age_confirmed_at
    ) VALUES (?, ?, ?, ?, ?, '', '', '', ?, ?, 1, ?, ?, ?, ?, 'active', '', 0, 1, ?)`,
    [id, email, handle, name, await hashPassword(password), worldview, traditionFromWorldview(worldview), colorFor(handle), initialsFor(name), bannerFor(handle), created, created],
  );
  const token = await issueEmailToken(id, "verify", 48);
  const verifyUrl = `${config.appUrl}/verify?token=${encodeURIComponent(token)}`;
  try {
    await sendMail({
      to: email,
      subject: "Verify your Discusr email",
      text: `Welcome to Discusr.\n\nVerify your email: ${verifyUrl}\n\nIf you didn't create this account, you can ignore this message.`,
    });
  } catch (error) {
    console.error(`[mail] verification email failed: ${error.message}`);
  }
  const user = await one("SELECT * FROM users WHERE id = ?", [id]);
  await createSession(res, id);
  res.status(201).json({
    user: await presentUserById(id, user),
    ...devExtras({ devVerifyUrl: verifyUrl }),
  });
}));

api.post("/auth/login", asyncRoute(async (req, res) => {
  const body = requireFields(req.body);
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  if (!rateLimit(`login:${clientIp(req)}:${email}`, 10, 15 * 60 * 1000)) throw new HttpError(429, "Too many attempts. Try again later.");
  const user = await one("SELECT * FROM users WHERE email = ?", [email]);
  if (!user) {
    await hashPassword(password || "missing-password");
    throw new HttpError(401, "Email or password is incorrect.");
  }
  const match = await verifyPassword(password, user.password_hash);
  if (!match) throw new HttpError(401, "Email or password is incorrect.");
  if (user.status === "deactivated") throw new HttpError(403, deactivatedMessage(user));
  await createSession(res, user.id);
  res.json({ user: await presentUserById(user.id, user) });
}));

api.post("/auth/logout", asyncRoute(async (req, res) => {
  await destroySession(req, res);
  res.json({ ok: true });
}));

api.post("/auth/verify", asyncRoute(async (req, res) => {
  const token = String(requireFields(req.body).token || "");
  const hash = sha256(token);
  const row = await one("SELECT * FROM email_tokens WHERE token_hash = ? AND purpose = 'verify'", [hash]);
  if (!row) throw new HttpError(400, "That verification link is invalid or expired.");
  const user = await one("SELECT * FROM users WHERE id = ?", [row.user_id]);
  if (user?.email_verified_at) {
    res.json({ ok: true });
    return;
  }
  if (row.used_at || row.expires_at <= nowIso()) throw new HttpError(400, "That verification link is invalid or expired.");
  await q("UPDATE email_tokens SET used_at = ? WHERE token_hash = ?", [nowIso(), row.token_hash]);
  await q("UPDATE users SET email_verified_at = ? WHERE id = ?", [nowIso(), row.user_id]);
  res.json({ ok: true });
}));

api.post("/auth/resend-verification", asyncRoute(async (req, res) => {
  const user = await requireUser(req);
  if (user.email_verified_at) {
    res.json({ ok: true });
    return;
  }
  if (!rateLimit(`verify:${user.id}`, 3, 60 * 60 * 1000)) throw new HttpError(429, "Too many attempts. Try again later.");
  const token = await issueEmailToken(user.id, "verify", 48);
  const verifyUrl = `${config.appUrl}/verify?token=${encodeURIComponent(token)}`;
  await sendMail({
    to: user.email,
    subject: "Verify your Discusr email",
    text: `Verify your email: ${verifyUrl}`,
  });
  res.json({ ok: true, ...devExtras({ devVerifyUrl: verifyUrl }) });
}));

api.post("/auth/forgot", asyncRoute(async (req, res) => {
  const email = String(requireFields(req.body).email || "").trim().toLowerCase();
  if (!rateLimit(`forgot:${clientIp(req)}`, 5, 60 * 60 * 1000)) throw new HttpError(429, "Too many attempts. Try again later.");
  const user = email ? await one("SELECT * FROM users WHERE email = ?", [email]) : null;
  let devResetUrl;
  if (user && user.status !== "deactivated") {
    const token = await issueEmailToken(user.id, "reset", 1);
    devResetUrl = `${config.appUrl}/reset?token=${encodeURIComponent(token)}`;
    try {
      await sendMail({
        to: user.email,
        subject: "Reset your Discusr password",
        text: `Reset your password: ${devResetUrl}\n\nThis link expires in one hour. If you didn't ask for it, you can ignore this message.`,
      });
    } catch (error) {
      console.error(`[mail] reset email failed: ${error.message}`);
    }
  }
  res.json({ ok: true, ...devExtras(devResetUrl ? { devResetUrl } : {}) });
}));

api.post("/auth/reset", asyncRoute(async (req, res) => {
  const body = requireFields(req.body);
  const password = String(body.password || "");
  if (password.length < 8 || password.length > 200) throw new HttpError(400, "Use a password of at least 8 characters.");
  const row = await consumeEmailToken(body.token, "reset");
  if (!row) throw new HttpError(400, "That reset link is invalid or expired.");
  await q("UPDATE users SET password_hash = ? WHERE id = ?", [await hashPassword(password), row.user_id]);
  await destroyUserSessions(row.user_id);
  const user = await one("SELECT * FROM users WHERE id = ?", [row.user_id]);
  if (user.status === "deactivated") {
    res.json({ ok: true });
    return;
  }
  await createSession(res, user.id);
  res.json({ ok: true, user: await presentUserById(user.id, user) });
}));

api.post("/auth/password", asyncRoute(async (req, res) => {
  const user = await requireUser(req);
  const body = requireFields(req.body);
  const next = String(body.next || "");
  if (next.length < 8 || next.length > 200) throw new HttpError(400, "Use a password of at least 8 characters.");
  if (!(await verifyPassword(String(body.current || ""), user.password_hash))) {
    throw new HttpError(400, "The current password is incorrect.");
  }
  await q("UPDATE users SET password_hash = ? WHERE id = ?", [await hashPassword(next), user.id]);
  await destroyUserSessions(user.id);
  await createSession(res, user.id);
  res.json({ ok: true });
}));

async function logPhotoReview(userId, imageUrl, status, reason, detail = "") {
  await q(
    "INSERT INTO photo_reviews (id, user_id, image_url, status, reason, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [newId(), userId, imageUrl, status, String(reason || "").slice(0, 500), String(detail || "").slice(0, 500), nowIso()],
  );
}

async function takeAvatar(user, next) {
  if (next === undefined) return { url: user.avatar_url || null };
  if (next === null || next === "") return { url: null };
  if (typeof next !== "string") throw new HttpError(400, "That image could not be read.");
  if (!next.startsWith("data:")) return { url: await resolveImage(user.avatar_url, next, "avatar") };
  const vision = captureAvatarReview();
  if (!vision) {
    const decision = await evaluateAvatar(next);
    const stored = await storeImage({ dataUrl: next, kind: "avatar" });
    await logPhotoReview(user.id, stored.url, decision.status, decision.reason, decision.detail || "");
    if (decision.status === "rejected") throw new HttpError(422, PHOTO_REJECTION, { code: "photo" });
    if (decision.status === "approved") return { url: stored.url };
    return {
      url: user.avatar_url || null,
      photoReview: { status: "pending", message: decision.message || PENDING_PHOTO_MESSAGE },
    };
  }
  // Publish the photo with the save. The vision check runs after the response,
  // and the photo comes back off the profile if it is rejected.
  const stored = await storeImage({ dataUrl: next, kind: "avatar" });
  return {
    url: stored.url,
    reviewLater: {
      dataUrl: next,
      url: stored.url,
      previous: user.avatar_url || null,
      vision,
    },
  };
}

function queueProfileReview(user, snapshot) {
  const textChanged = snapshot.next.name !== snapshot.previous.name
    || snapshot.next.bio !== snapshot.previous.bio
    || snapshot.next.location !== snapshot.previous.location;
  if (!snapshot.avatar && !(textChanged && moderationWillUseModel())) return;
  setImmediate(() => {
    reviewProfileInBackground(user, snapshot).catch((error) => {
      console.error(`[moderation] background profile review failed: ${error.message}`);
    });
  });
}

async function revertProfileField(userId, field, snapshot) {
  if (field === "name") {
    await q(
      "UPDATE users SET name = ?, initials = ? WHERE id = ? AND name = ?",
      [snapshot.previous.name, snapshot.previous.initials, userId, snapshot.next.name],
    );
    const row = await one("SELECT name FROM users WHERE id = ?", [userId]);
    return Boolean(row && row.name === snapshot.previous.name);
  }
  if (field === "bio") {
    await q("UPDATE users SET bio = ? WHERE id = ? AND bio = ?", [snapshot.previous.bio, userId, snapshot.next.bio]);
    const row = await one("SELECT bio FROM users WHERE id = ?", [userId]);
    return Boolean(row && row.bio === snapshot.previous.bio);
  }
  await q(
    "UPDATE users SET location = ? WHERE id = ? AND location = ?",
    [snapshot.previous.location, userId, snapshot.next.location],
  );
  const row = await one("SELECT location FROM users WHERE id = ?", [userId]);
  return Boolean(row && (row.location || "") === (snapshot.previous.location || ""));
}

async function reviewAvatarInBackground(user, job) {
  const decision = await evaluateAvatar(job.dataUrl, { vision: job.vision });
  await logPhotoReview(user.id, job.url, decision.status, decision.reason, decision.detail || "");
  if (decision.status === "approved") return;
  await q("UPDATE users SET avatar_url = ? WHERE id = ? AND avatar_url = ?", [job.previous, user.id, job.url]);
  const row = await one("SELECT avatar_url FROM users WHERE id = ?", [user.id]);
  const current = row?.avatar_url || null;
  if (current !== (job.previous || null)) return;
  const message = decision.status === "rejected" ? PHOTO_REJECTION : (decision.message || PENDING_PHOTO_MESSAGE);
  await notify({
    userId: user.id,
    type: "photo",
    actorId: null,
    title: "Profile photo",
    body: message,
    href: `/profile/${user.handle}`,
  });
}

async function reviewProfileInBackground(user, snapshot) {
  if (snapshot.avatar) await reviewAvatarInBackground(user, snapshot.avatar);
  if (!moderationWillUseModel()) return;
  for (const field of ["name", "bio", "location"]) {
    if (snapshot.next[field] !== snapshot.previous[field]) {
      const decision = await evaluateModeration({ text: snapshot.next[field], source: field });
      if (!decision.allowed) {
        const reverted = await revertProfileField(user.id, field, snapshot);
        if (reverted) await applyDecision(user, decision, field);
      }
    }
  }
}

function queueTextRemoval(user, snapshot) {
  if (!moderationWillUseModel()) return;
  setImmediate(() => {
    reviewTextRemoval(user, snapshot).catch((error) => {
      console.error(`[moderation] background review failed: ${error.message}`);
    });
  });
}

async function reviewTextRemoval(user, snapshot) {
  const decision = await evaluateModeration({ text: snapshot.text, source: snapshot.source });
  if (decision.allowed) return;
  if (snapshot.kind === "message") {
    const current = await one("SELECT body FROM messages WHERE id = ?", [snapshot.id]);
    if (!current || current.body !== snapshot.text) return;
    await q("DELETE FROM messages WHERE id = ? AND body = ?", [snapshot.id, snapshot.text]);
    if (await one("SELECT id FROM messages WHERE id = ?", [snapshot.id])) return;
  } else if (snapshot.kind === "appeal") {
    const current = await one("SELECT body FROM appeals WHERE id = ?", [snapshot.id]);
    if (!current || current.body !== snapshot.text) return;
    await q("DELETE FROM appeals WHERE id = ? AND body = ?", [snapshot.id, snapshot.text]);
    if (await one("SELECT id FROM appeals WHERE id = ?", [snapshot.id])) return;
  } else {
    return;
  }
  await applyDecision(user, decision, snapshot.source);
}

api.patch("/me", asyncRoute(async (req, res) => {
  const user = await requireUser(req);
  if (user.status === "suspended") throw new HttpError(403, "Your account is suspended pending investigation.");
  const body = requireFields(req.body);
  const name = String(body.name ?? user.name).trim();
  const bio = String(body.bio ?? user.bio);
  const location = String(body.location ?? user.location).trim().slice(0, 80);
  const worldview = body.worldview === undefined ? mainBelief(user.worldview) : cleanWorldview(body.worldview);
  if (!name || name.length > 50) throw new HttpError(400, "Enter a name, up to 50 characters.");
  if (bio.length > 160) throw new HttpError(400, "Bios stop at 160 characters.");
  if (name !== user.name.trim()) assertPublicIdentity(name, user);
  if (location !== String(user.location || "").trim()) assertPublicIdentity(location, user);
  const avatar = await takeAvatar(user, body.photo);
  const savedBio = bio.trim();
  if (name !== user.name.trim()) await assertLocalModeration(user, { text: name, source: "name" });
  if (location !== String(user.location || "").trim()) await assertLocalModeration(user, { text: location, source: "location" });
  if (bio !== user.bio) await assertLocalModeration(user, { text: bio, source: "bio" });
  const website = body.website === undefined ? user.website : cleanWebsite(body.website);
  const banner = await resolveImage(user.banner_url, body.bannerImage, "banner");
  const showFaith = body.showFaithTag === undefined ? user.show_faith_tag : (body.showFaithTag ? 1 : 0);
  await q(
    `UPDATE users SET name = ?, bio = ?, location = ?, website = ?, worldview = ?, tradition = ?,
     show_faith_tag = ?, initials = ?, avatar_url = ?, banner_url = ? WHERE id = ?`,
    [name, savedBio, location, website, worldview, traditionFromWorldview(worldview), showFaith, initialsFor(name), avatar.url, banner, user.id],
  );
  const fresh = await one("SELECT * FROM users WHERE id = ?", [user.id]);
  res.json({
    user: await presentUserById(user.id, fresh),
    ...(avatar.photoReview ? { photoReview: avatar.photoReview } : {}),
  });
  queueProfileReview(user, {
    previous: {
      name: user.name,
      bio: user.bio,
      location: user.location || "",
      initials: user.initials,
    },
    next: { name, bio: savedBio, location },
    avatar: avatar.reviewLater || null,
  });
}));

const DUPLICATE_POST_WINDOW_MS = 30 * 1000;
const postChains = new Map();

// Runs post creation for one user one request at a time, so two taps that arrive together
// can't both pass the duplicate check before either one is saved.
function withUserPostLock(userId, fn) {
  const previous = postChains.get(userId) || Promise.resolve();
  const run = previous.then(fn, fn);
  const tail = run.then(() => {}, () => {});
  postChains.set(userId, tail);
  tail.then(() => {
    if (postChains.get(userId) === tail) postChains.delete(userId);
  });
  return run;
}

api.post("/posts", asyncRoute(async (req, res) => {
  const user = await requireUser(req);
  await withUserPostLock(user.id, () => createPost(req, res, user));
}));

async function assertLocalModeration(user, input) {
  const decision = await evaluateModeration(input, { llm: null });
  await rejectIfBlocked(user, decision, input.source);
}

function queuePostReview(user, snapshot) {
  if (!moderationWillUseModel()) return;
  setImmediate(() => {
    reviewPostInBackground(user, snapshot).catch((error) => {
      console.error(`[moderation] background review failed: ${error.message}`);
    });
  });
}

async function reviewPostInBackground(user, snapshot) {
  const decision = await evaluateModeration({
    text: snapshot.text,
    quote: snapshot.quote,
    citation: snapshot.citation,
    source: snapshot.source,
  });
  if (decision.allowed) return;
  const current = await one("SELECT body, removed FROM posts WHERE id = ?", [snapshot.postId]);
  if (!current || Number(current.removed) === 1 || current.body !== snapshot.text) return;
  if (snapshot.previous) {
    await q(
      "UPDATE posts SET body = ?, word_count = ?, edited_at = ? WHERE id = ? AND removed = 0 AND body = ?",
      [snapshot.previous.body, snapshot.previous.wordCount, snapshot.previous.editedAt, snapshot.postId, snapshot.text],
    );
    const reverted = await one("SELECT body FROM posts WHERE id = ?", [snapshot.postId]);
    if (!reverted || reverted.body !== snapshot.previous.body) return;
  } else {
    await q("UPDATE posts SET removed = 1 WHERE id = ? AND removed = 0 AND body = ?", [snapshot.postId, snapshot.text]);
    const hidden = await one("SELECT removed FROM posts WHERE id = ?", [snapshot.postId]);
    if (!hidden || Number(hidden.removed) !== 1) return;
    await q("DELETE FROM boosts WHERE post_id = ?", [snapshot.postId]);
    await q("UPDATE users SET pinned_post_id = NULL WHERE pinned_post_id = ?", [snapshot.postId]);
  }
  await applyDecision(user, decision, snapshot.source);
}

async function createPost(req, res, user) {
  assertCan(user, "canPost");
  if (!rateLimit(`posts:minute:${user.id}`, policy.postsPerMinute, 60 * 1000)) {
    throw new HttpError(429, "You're posting too quickly. Wait a minute and try again.");
  }
  if (!rateLimit(`posts:hour:${user.id}`, policy.postsPerHour, 60 * 60 * 1000)) {
    throw new HttpError(429, "You've reached the posting limit for this hour. Try again a little later.");
  }
  const body = requireFields(req.body);
  const text = cleanPostText(body.text);
  const source = body.source && typeof body.source === "object" ? body.source : null;
  const quote = source ? String(source.text || "").trim() : "";
  const citation = source ? String(source.citation || "").trim() : "";
  assertPostLength(user, text);
  if (quote && !citation) throw new HttpError(400, "Add who said it, or where it is from.");
  if (quote.length > 2000 || citation.length > 200) throw new HttpError(400, "That quotation is too long.");
  const sourceKind = body.replyToId ? "reply" : "post";
  await assertLocalModeration(user, { text, quote, citation, source: sourceKind });
  let replyTo = null;
  let rootId = null;
  let replyAuthorId = null;
  let topic = body.topicSlug ? String(body.topicSlug).slice(0, 80) : null;
  if (body.replyToId) {
    const parent = await one("SELECT * FROM posts WHERE id = ? AND removed = 0 AND listed = 1", [String(body.replyToId)]);
    if (!parent) throw new HttpError(404, "That post isn't here.");
    replyTo = parent.id;
    rootId = parent.root_id;
    replyAuthorId = parent.author_id;
    topic = parent.topic_slug;
  }
  // A repeated tap while the first request is still being moderated must not publish the same post twice.
  if (!body.image) {
    const since = new Date(Date.now() - DUPLICATE_POST_WINDOW_MS).toISOString();
    const recent = await q(
      `SELECT id, reply_to_id, quote_text, quote_citation, image_url FROM posts
       WHERE author_id = ? AND removed = 0 AND body = ? AND created_at >= ?
       ORDER BY created_at DESC LIMIT 10`,
      [user.id, text, since],
    );
    const duplicate = recent.find((row) =>
      (row.reply_to_id || null) === (replyTo || null)
      && (row.quote_text || "") === (quote || "")
      && (row.quote_citation || "") === (citation || "")
      && !row.image_url);
    if (duplicate) {
      res.status(200).json({ post: await presentOnePost(duplicate.id, user.id), duplicate: true });
      return;
    }
  }
  const id = newId();
  rootId = rootId || id;
  let imageUrl = null;
  if (body.image) imageUrl = await resolveImage(null, body.image, "post");
  const created = nowIso();
  await q(
    `INSERT INTO posts (
      id, author_id, body, reply_to_id, root_id, topic_slug, quote_text, quote_citation, image_url, word_count, listed, removed, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?)`,
    [id, user.id, text, replyTo, rootId, topic, quote || null, citation || null, imageUrl, countWords(text), created],
  );
  if (replyTo) {
    await notify({
      userId: replyAuthorId,
      type: "reply",
      actorId: user.id,
      postId: id,
      title: `${user.name} replied to your post`,
      body: text.slice(0, 180),
      href: `/post/${rootId}`,
    });
  }
  const post = await presentOnePost(id, user.id);
  res.status(201).json({ post });
  queuePostReview(user, {
    postId: id,
    text,
    quote,
    citation,
    source: sourceKind,
    previous: null,
  });
}

api.post("/posts/:id/react", asyncRoute(async (req, res) => {
  const user = await requireUser(req);
  const kind = String(requireFields(req.body).kind || "");
  if (!["like", "well_argued", "repost", "bookmark"].includes(kind)) throw new HttpError(400, "Unknown reaction.");
  if (kind !== "bookmark") assertCan(user, "canReact");
  const post = await one("SELECT * FROM posts WHERE id = ? AND removed = 0 AND listed = 1", [req.params.id]);
  if (!post) throw new HttpError(404, "That post isn't here.");
  const existing = await one("SELECT user_id FROM reactions WHERE user_id = ? AND post_id = ? AND kind = ?", [user.id, post.id, kind]);
  if (existing) {
    await q("DELETE FROM reactions WHERE user_id = ? AND post_id = ? AND kind = ?", [user.id, post.id, kind]);
  } else {
    await q(
      "INSERT INTO reactions (user_id, post_id, kind, created_at) VALUES (?, ?, ?, ?)",
      [user.id, post.id, kind, nowIso()],
    );
    const titles = {
      like: `${user.name} liked your post`,
      repost: `${user.name} reposted your post`,
      well_argued: `${user.name} marked your post Well argued`,
    };
    if (titles[kind]) {
      await notify({
        userId: post.author_id,
        type: kind === "well_argued" ? "well_argued" : kind,
        actorId: user.id,
        postId: post.id,
        title: titles[kind],
        body: post.body.slice(0, 180),
        href: `/post/${post.root_id}`,
      });
    }
  }
  res.json({ post: await presentOnePost(post.id, user.id) });
}));

api.patch("/posts/:id", asyncRoute(async (req, res) => {
  const user = await requireUser(req);
  assertCan(user, "canPost");
  const post = await one("SELECT * FROM posts WHERE id = ? AND removed = 0 AND listed = 1", [req.params.id]);
  if (!post) throw new HttpError(404, "That post isn't here.");
  if (post.author_id !== user.id) throw new HttpError(403, "You can edit your own posts.");
  const text = cleanPostText(requireFields(req.body).text);
  assertPostLength(user, text);
  if (text === post.body) {
    res.json({ post: await presentOnePost(post.id, user.id) });
    return;
  }
  const source = post.reply_to_id ? "reply" : "post";
  const quote = post.quote_text || "";
  const citation = post.quote_citation || "";
  await assertLocalModeration(user, { text, quote, citation, source });
  const previous = { body: post.body, wordCount: post.word_count, editedAt: post.edited_at };
  const editedAt = nowIso();
  await q(
    "UPDATE posts SET body = ?, word_count = ?, edited_at = ? WHERE id = ?",
    [text, countWords(text), editedAt, post.id],
  );
  res.json({ post: await presentOnePost(post.id, user.id) });
  queuePostReview(user, {
    postId: post.id,
    text,
    quote,
    citation,
    source,
    previous,
  });
}));

api.delete("/posts/:id", asyncRoute(async (req, res) => {
  const user = await requireUser(req);
  const post = await one("SELECT * FROM posts WHERE id = ? AND removed = 0", [req.params.id]);
  if (!post) throw new HttpError(404, "That post isn't here.");
  if (post.author_id !== user.id && !isDiscusrAdmin(user)) {
    throw new HttpError(403, "You can delete your own posts.");
  }
  await transaction(async () => {
    await q("UPDATE posts SET removed = 1 WHERE id = ?", [post.id]);
    await q("DELETE FROM boosts WHERE post_id = ?", [post.id]);
    await q("UPDATE users SET pinned_post_id = NULL WHERE pinned_post_id = ?", [post.id]);
  });
  res.json({ ok: true, id: post.id });
}));

api.post("/posts/:id/boost", asyncRoute(async (req, res) => {
  const user = await requireUser(req);
  assertCan(user, "canReact");
  const post = await one("SELECT * FROM posts WHERE id = ? AND removed = 0 AND listed = 1", [req.params.id]);
  if (!post) throw new HttpError(404, "That post isn't here.");
  const existing = await one("SELECT created_at FROM boosts WHERE user_id = ? AND post_id = ?", [user.id, post.id]);
  let boost = null;
  if (existing) {
    await q("DELETE FROM boosts WHERE user_id = ? AND post_id = ?", [user.id, post.id]);
  } else {
    const created = nowIso();
    await q("INSERT INTO boosts (user_id, post_id, created_at) VALUES (?, ?, ?)", [user.id, post.id, created]);
    boost = { userId: user.id, postId: post.id, sort: new Date(created).getTime() };
    await notify({
      userId: post.author_id,
      type: "boost",
      actorId: user.id,
      postId: post.id,
      title: `${user.name} boosted your post`,
      body: post.body.slice(0, 180),
      href: `/post/${post.root_id}`,
    });
  }
  res.json({ post: await presentOnePost(post.id, user.id), boost });
}));

api.post("/posts/:id/pin", asyncRoute(async (req, res) => {
  const user = await requireUser(req);
  const post = await one("SELECT * FROM posts WHERE id = ? AND removed = 0 AND listed = 1", [req.params.id]);
  if (!post) throw new HttpError(404, "That post isn't here.");
  if (post.author_id !== user.id) throw new HttpError(403, "You can pin your own posts.");
  const current = await one("SELECT pinned_post_id FROM users WHERE id = ?", [user.id]);
  const previous = current?.pinned_post_id || null;
  let unpinnedId = null;
  if (previous === post.id) {
    await q("UPDATE users SET pinned_post_id = NULL WHERE id = ?", [user.id]);
  } else {
    await q("UPDATE users SET pinned_post_id = ? WHERE id = ?", [post.id, user.id]);
    if (previous) unpinnedId = previous;
  }
  res.json({ post: await presentOnePost(post.id, user.id), unpinnedId });
}));

api.post("/follows/:id", asyncRoute(async (req, res) => {
  const user = await requireUser(req);
  assertCan(user, "canFollow");
  const target = await one("SELECT * FROM users WHERE id = ? AND listed = 1", [req.params.id]);
  if (!target) throw new HttpError(404, "That account isn't here.");
  if (target.id === user.id) throw new HttpError(400, "You can't follow yourself.");
  const existing = await one("SELECT follower_id FROM follows WHERE follower_id = ? AND followee_id = ?", [user.id, target.id]);
  if (existing) {
    await q("DELETE FROM follows WHERE follower_id = ? AND followee_id = ?", [user.id, target.id]);
  } else {
    await q("INSERT INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)", [user.id, target.id, nowIso()]);
    await notify({
      userId: target.id,
      type: "follow",
      actorId: user.id,
      title: `${user.name} followed you`,
      href: `/profile/${user.handle}`,
    });
  }
  const presented = await presentFollowState(user, target.id);
  res.json(presented);
}));

api.post("/notifications/:id/read", asyncRoute(async (req, res) => {
  const user = await requireUser(req);
  await q("UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL", [nowIso(), req.params.id, user.id]);
  res.json({ ok: true });
}));

api.post("/notifications/read-all", asyncRoute(async (req, res) => {
  const user = await requireUser(req);
  await q("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL", [nowIso(), user.id]);
  res.json({ ok: true });
}));

api.post("/conversations", asyncRoute(async (req, res) => {
  const user = await requireUser(req);
  assertCan(user, "canDm");
  const otherId = String(requireFields(req.body).userId || "");
  const other = await one("SELECT * FROM users WHERE id = ? AND listed = 1", [otherId]);
  if (!other) throw new HttpError(404, "That account isn't here.");
  if (other.id === user.id) throw new HttpError(400, "You can't message yourself.");
  const existing = await one(
    `SELECT c.id FROM conversations c
     JOIN conversation_members a ON a.conversation_id = c.id AND a.user_id = ?
     JOIN conversation_members b ON b.conversation_id = c.id AND b.user_id = ?`,
    [user.id, other.id],
  );
  if (existing) {
    res.json({ id: existing.id });
    return;
  }
  const id = newId();
  const created = nowIso();
  await q("INSERT INTO conversations (id, created_at) VALUES (?, ?)", [id, created]);
  await q("INSERT INTO conversation_members (conversation_id, user_id, last_read_at) VALUES (?, ?, ?)", [id, user.id, created]);
  await q("INSERT INTO conversation_members (conversation_id, user_id, last_read_at) VALUES (?, ?, NULL)", [id, other.id]);
  res.status(201).json({ id });
}));

api.post("/conversations/:id/read", asyncRoute(async (req, res) => {
  const user = await requireUser(req);
  await q(
    "UPDATE conversation_members SET last_read_at = ? WHERE conversation_id = ? AND user_id = ?",
    [nowIso(), req.params.id, user.id],
  );
  res.json({ ok: true });
}));

api.post("/conversations/:id/messages", asyncRoute(async (req, res) => {
  const user = await requireUser(req);
  assertCan(user, "canDm");
  const member = await one(
    "SELECT conversation_id FROM conversation_members WHERE conversation_id = ? AND user_id = ?",
    [req.params.id, user.id],
  );
  if (!member) throw new HttpError(404, "That conversation isn't here.");
  const text = String(requireFields(req.body).text || "").trim();
  if (!text) throw new HttpError(400, "Write a message first.");
  if (text.length > 2000) throw new HttpError(400, "That message is too long.");
  await assertLocalModeration(user, { text, source: "dm" });
  const id = newId();
  const created = nowIso();
  await q(
    "INSERT INTO messages (id, conversation_id, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?)",
    [id, req.params.id, user.id, text, created],
  );
  await q(
    "UPDATE conversation_members SET last_read_at = ? WHERE conversation_id = ? AND user_id = ?",
    [created, req.params.id, user.id],
  );
  res.status(201).json({ message: { id, senderId: user.id, text, time: "now" } });
  queueTextRemoval(user, { kind: "message", id, text, source: "dm" });
}));

api.get("/appeals", asyncRoute(async (req, res) => {
  const user = await requireUser(req);
  const strikes = await q("SELECT * FROM strikes WHERE user_id = ? ORDER BY created_at DESC", [user.id]);
  const appeals = await q("SELECT * FROM appeals WHERE user_id = ? ORDER BY created_at DESC", [user.id]);
  const active = strikes.filter((strike) => !strike.resolved_at).length;
  res.json({
    status: user.status,
    statusNote: user.status_note || "",
    strikeLimit: policy.strikeLimit,
    activeStrikes: active,
    strikes: strikes.map(presentStrike),
    appeals: appeals.map(presentAppeal),
  });
}));

api.post("/appeals", asyncRoute(async (req, res) => {
  const user = await requireUser(req);
  const body = String(requireFields(req.body).body || "").trim();
  const strikeId = requireFields(req.body).strikeId ? String(req.body.strikeId) : null;
  if (body.length < 10 || body.length > 2000) throw new HttpError(400, "Write at least a few sentences, up to 2000 characters.");
  const open = Number((await one("SELECT COUNT(*) AS n FROM appeals WHERE user_id = ? AND status = 'received'", [user.id])).n);
  if (open >= 20) throw new HttpError(400, `You already have appeals waiting. A suspension is pending investigation. ${INVESTIGATION_OUTCOMES}`);
  await assertLocalModeration(user, { text: body, source: "appeal" });
  if (strikeId) {
    const strike = await one("SELECT id FROM strikes WHERE id = ? AND user_id = ?", [strikeId, user.id]);
    if (!strike) throw new HttpError(404, "That strike isn't on your account.");
  }
  const id = newId();
  await q(
    "INSERT INTO appeals (id, user_id, strike_id, body, status, created_at) VALUES (?, ?, ?, ?, 'received', ?)",
    [id, user.id, strikeId, body, nowIso()],
  );
  res.status(201).json({ appeal: { id, status: "received" } });
  queueTextRemoval(user, { kind: "appeal", id, text: body, source: "appeal" });
}));

api.get("/admin/overview", asyncRoute(async (req, res) => {
  const user = await requireUser(req);
  if (!Number(user.is_admin)) throw new HttpError(403, "This view is for account review.");
  const people = await q(
    `SELECT * FROM users WHERE is_admin = 0 AND (
      status != 'active' OR id IN (SELECT user_id FROM strikes) OR id IN (SELECT user_id FROM appeals)
      OR id IN (SELECT user_id FROM photo_reviews)
    ) ORDER BY created_at DESC`,
  );
  const strikes = await q("SELECT * FROM strikes ORDER BY created_at DESC LIMIT 200");
  const appeals = await q("SELECT * FROM appeals ORDER BY created_at DESC LIMIT 200");
  const events = await q("SELECT * FROM account_events ORDER BY created_at DESC LIMIT 200");
  const photos = await q("SELECT * FROM photo_reviews ORDER BY created_at DESC LIMIT 200");
  res.json({
    users: people.map((person) => ({
      id: person.id,
      name: person.name,
      handle: person.handle,
      email: person.email,
      status: person.status,
      statusNote: person.status_note || "",
      createdAt: person.created_at,
    })),
    strikes: strikes.map(presentStrike),
    appeals: appeals.map(presentAppeal),
    photoReviews: photos.map((item) => ({
      id: item.id,
      userId: item.user_id,
      imageUrl: item.image_url,
      status: item.status,
      reason: item.reason,
      detail: item.detail,
      createdAt: item.created_at,
    })),
    events: events.map((item) => ({
      id: item.id,
      userId: item.user_id,
      actorId: item.actor_id,
      type: item.type,
      detail: item.detail,
      createdAt: item.created_at,
    })),
  });
}));

api.post("/admin/users/:id/status", asyncRoute(async (req, res) => {
  const admin = await requireUser(req);
  if (!Number(admin.is_admin)) throw new HttpError(403, "This view is for account review.");
  const body = requireFields(req.body);
  const status = String(body.status || "");
  const note = String(body.note || "").trim().slice(0, 500);
  if (!ACCOUNT_STATUSES.includes(status)) throw new HttpError(400, "Unknown account state.");
  if (needsCitation(status) && !note) {
    throw new HttpError(400, "Enter the cited violation. Restricted and deactivated outcomes require it.");
  }
  const target = await one("SELECT * FROM users WHERE id = ?", [req.params.id]);
  if (!target) throw new HttpError(404, "That account isn't here.");
  if (target.id === admin.id) throw new HttpError(400, "Change another account, not your own.");
  await q("UPDATE users SET status = ?, status_note = ? WHERE id = ?", [status, note, target.id]);
  if (resolvesStrikes(status)) {
    await q("UPDATE strikes SET resolved_at = ? WHERE user_id = ? AND resolved_at IS NULL", [nowIso(), target.id]);
  }
  await q(
    "INSERT INTO account_events (id, user_id, actor_id, type, detail, created_at) VALUES (?, ?, ?, 'status', ?, ?)",
    [newId(), target.id, admin.id, `${target.status} → ${status}${note ? ` — ${note}` : ""}`, nowIso()],
  );
  await notify({
    userId: target.id,
    type: "status",
    actorId: null,
    title: `Account ${status}`,
    body: reviewNotice(status, note),
    href: "/appeals",
  });
  res.json({ ok: true, status });
}));

function presentStrike(row) {
  return {
    id: row.id,
    userId: row.user_id,
    source: row.source,
    offendingText: row.offending_text,
    reason: row.reason,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
  };
}

function presentAppeal(row) {
  return {
    id: row.id,
    userId: row.user_id,
    strikeId: row.strike_id,
    body: row.body,
    status: row.status,
    createdAt: row.created_at,
  };
}

api.post("/stripe/checkout", asyncRoute(async (req, res) => {
  const user = await requireUser(req);
  if (!rateLimit(`stripe:checkout:${user.id}`, 8, 60 * 60 * 1000)) {
    throw new HttpError(429, "Too many attempts. Try again later.");
  }
  const plan = String(requireFields(req.body).plan || "");
  res.json(await createCheckoutSession(user, plan));
}));

api.post("/stripe/portal", asyncRoute(async (req, res) => {
  const user = await requireUser(req);
  if (!rateLimit(`stripe:portal:${user.id}`, 12, 60 * 60 * 1000)) {
    throw new HttpError(429, "Too many attempts. Try again later.");
  }
  res.json(await createPortalSession(user));
}));

api.use((req, res) => {
  res.status(404).json({ error: "Not found." });
});
