import { q, one, transaction } from "./db.js";
import { newId, nowIso } from "./ids.js";
import { policy } from "./policy.js";

export async function notify({ userId, type, actorId = null, postId = null, title, body = "", href = "" }) {
  if (!userId || userId === actorId) return;
  await q(
    `INSERT INTO notifications (id, user_id, type, actor_id, post_id, title, body, href, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [newId(), userId, type, actorId, postId, title, body, href, nowIso()],
  );
}

async function event(userId, actorId, type, detail) {
  await q(
    "INSERT INTO account_events (id, user_id, actor_id, type, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    [newId(), userId, actorId, type, detail.slice(0, 500), nowIso()],
  );
}

export async function recordSafety(user, { source, text, reason }) {
  const created = nowIso();
  await q(
    "INSERT INTO safety_reports (id, user_id, source, offending_text, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    [newId(), user.id, source, String(text || "").slice(0, 2000), reason, created],
  );
  await event(user.id, user.id, "safety", `${source}: ${reason}`);
}

export async function forceSuspend(user, reason) {
  const fresh = await one("SELECT status FROM users WHERE id = ?", [user.id]);
  if (!fresh || fresh.status === "deactivated" || fresh.status === "suspended") return;
  await q("UPDATE users SET status = 'suspended', status_note = ? WHERE id = ?", [reason, user.id]);
  await notify({
    userId: user.id,
    type: "suspension",
    title: "Account suspended",
    body: "Your account is suspended pending investigation. You can submit an appeal. What happens after that is still to be defined.",
    href: "/appeals",
  });
  await event(user.id, user.id, "suspended", reason);
}

export async function recordStrikes(user, { source, excerpts, reason, kind }) {
  return transaction(async () => {
    const fresh = await one("SELECT * FROM users WHERE id = ?", [user.id]);
    let active = Number((await one(
      "SELECT COUNT(*) AS n FROM strikes WHERE user_id = ? AND resolved_at IS NULL",
      [fresh.id],
    )).n);
    const limit = policy.strikeLimit;
    let suspended = fresh.status === "suspended";
    for (const excerpt of excerpts) {
      active += 1;
      const created = nowIso();
      const text = String(excerpt || "").slice(0, 2000);
      await q(
        "INSERT INTO strikes (id, user_id, source, offending_text, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        [newId(), fresh.id, source, text, reason, created],
      );
      const place = { post: "post", reply: "reply", dm: "message", bio: "bio", appeal: "appeal", name: "name", location: "location" }[source] || "post";
      const threat = kind === "threat";
      await q(
        `INSERT INTO notifications (id, user_id, type, actor_id, post_id, title, body, href, created_at)
         VALUES (?, ?, 'strike', NULL, NULL, ?, ?, '/appeals', ?)`,
        [
          newId(),
          fresh.id,
          threat ? `Strike ${active} of ${limit} — threat` : `Strike ${active} of ${limit} — profanity`,
          threat
            ? `Your ${place} was not published because it threatened violence.`
            : `Your ${place} was not published because it contained a curse word. AI moderation applies this to language, not to beliefs.`,
          created,
        ],
      );
      await event(fresh.id, fresh.id, "strike", `${reason} — ${text.slice(0, 240)}`);
      const canSuspend = fresh.status === "active" || fresh.status === "reinstated" || fresh.status === "restricted";
      if (active >= limit && canSuspend && !suspended) {
        suspended = true;
        await q(
          "UPDATE users SET status = 'suspended', status_note = ? WHERE id = ?",
          ["Suspended after the strike limit, pending investigation.", fresh.id],
        );
        await q(
          `INSERT INTO notifications (id, user_id, type, actor_id, post_id, title, body, href, created_at)
           VALUES (?, ?, 'suspension', NULL, NULL, ?, ?, '/appeals', ?)`,
          [
            newId(),
            fresh.id,
            "Account suspended",
            "Reaching the strike limit suspends the account pending investigation. You can appeal. The outcome is still to be defined.",
            nowIso(),
          ],
        );
        await event(fresh.id, fresh.id, "suspended", "Reached the strike limit.");
      }
    }
    return { strikes: active, limit, suspended };
  });
}

export async function applyDecision(user, decision, source) {
  if (decision.allowed) return null;
  if (decision.kind === "threat") {
    await recordSafety(user, { source, text: decision.excerpts?.[0] || "", reason: decision.reason });
    if (decision.suspendNow) await forceSuspend(user, decision.reason);
  }
  if (!decision.strike) {
    const active = Number((await one(
      "SELECT COUNT(*) AS n FROM strikes WHERE user_id = ? AND resolved_at IS NULL",
      [user.id],
    )).n);
    const fresh = await one("SELECT status FROM users WHERE id = ?", [user.id]);
    return {
      strikes: active,
      limit: policy.strikeLimit,
      suspended: fresh.status === "suspended",
      code: "threat",
    };
  }
  const result = await recordStrikes(user, {
    source,
    excerpts: decision.excerpts,
    reason: decision.reason,
    kind: decision.kind,
  });
  return { ...result, code: decision.kind === "threat" ? "threat" : "strike" };
}
