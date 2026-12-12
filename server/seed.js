import path from "node:path";
import { pathToFileURL } from "node:url";
import { config } from "./config.js";
import { q, one } from "./db.js";
import { nowIso } from "./ids.js";
import { hashPassword } from "./passwords.js";
import { policy, traditionFromWorldview } from "./policy.js";
import { countWords } from "../src/moderation.js";
import { conversations, notifications, posts, users } from "../src/data.js";

const SEALED = new Set(["grace", "david", "fatima", "arjun", "linh", "maya", "leila"]);
const DATA_TABLES = [
  "account_events",
  "safety_reports",
  "appeals",
  "strikes",
  "messages",
  "conversation_members",
  "conversations",
  "notifications",
  "reactions",
  "posts",
  "follows",
  "email_tokens",
  "sessions",
  "users",
];

function ago(label) {
  const match = /^(\d+)(m|h|d)$/.exec(label || "");
  if (!match) return new Date();
  const amount = Number(match[1]);
  const unit = match[2] === "m" ? 60000 : match[2] === "h" ? 3600000 : 86400000;
  return new Date(Date.now() - amount * unit);
}

function joinedInstant(label) {
  const months = {
    january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
    july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
  };
  const match = /^([A-Za-z]+) (\d{4})$/.exec(label || "");
  if (!match) return new Date().toISOString();
  return new Date(Date.UTC(Number(match[2]), months[match[1].toLowerCase()], 15, 16, 0, 0)).toISOString();
}

function historyBody(index) {
  let text = `Note ${index}. I want to restate the claim fairly before I answer it. The argument belongs on the text, the interpretation, and the consequence for a person who is living with the question. A one-line reaction would not carry this. I am trying to say what the other tradition is worried about, where I still cannot follow it, and what I would need to hear in order to change my mind.`;
  while (countWords(text) < policy.seal.minWords + 5) {
    text += " The question is still open, and I am still trying to state it fairly.";
  }
  return text;
}

async function react(userId, postId, kind, created) {
  await q(
    `INSERT INTO reactions (user_id, post_id, kind, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (user_id, post_id, kind) DO NOTHING`,
    [userId, postId, kind, created],
  );
}

export async function seedIfEmpty({ force = false } = {}) {
  if (config.isProd) {
    console.log("Demo seeding is disabled in production.");
    return { seeded: false };
  }
  if (force) {
    if (config.isProd) throw new Error("Refusing to reseed a production database.");
    for (const table of DATA_TABLES) await q(`DELETE FROM ${table}`);
  }
  const existing = await one("SELECT COUNT(*) AS n FROM users");
  if (Number(existing.n) > 0) return { seeded: false };

  const password = process.env.SEED_PASSWORD || "discusr-demo";
  const passwordHash = await hashPassword(password);
  const stamped = nowIso();

  for (const user of users) {
    const created = user.id === "elena"
      ? new Date(Date.now() - (276 * 86400000) - (2 * 3600000)).toISOString()
      : joinedInstant(user.joined);
    await q(
      `INSERT INTO users (
        id, email, handle, name, password_hash, bio, location, website, worldview, tradition,
        show_faith_tag, color, initials, banner, avatar_url, created_at, email_verified_at,
        status, status_note, is_admin, listed
      ) VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?, 1, ?, ?, ?, ?, ?, ?, 'active', '', 0, 1)`,
      [
        user.id,
        `${user.handle}@discusr.example`,
        user.handle,
        user.name,
        passwordHash,
        user.bio,
        user.location,
        user.worldview,
        traditionFromWorldview(user.worldview),
        user.color,
        user.initials,
        user.banner,
        user.photo || null,
        created,
        stamped,
      ],
    );
  }

  await q(
    `INSERT INTO users (
      id, email, handle, name, password_hash, bio, location, website, worldview, tradition,
      show_faith_tag, color, initials, banner, created_at, email_verified_at, status, status_note, is_admin, listed
    ) VALUES ('ops', 'ops@discusr.example', 'ops', 'Discusr Ops', ?, ?, '', '', '', '', 0, '#0f6e6b', 'DO', ?, ?, ?, 'active', '', 1, 0)`,
    [
      passwordHash,
      "Operations account for suspension review. Not a moderator, and not part of the public directory.",
      "linear-gradient(120deg, #10211f 0%, #0f6e6b 60%, #e7d3b0 100%)",
      stamped,
      stamped,
    ],
  );

  for (const post of posts) {
    const created = new Date(ago(post.time).getTime() + post.sort).toISOString();
    await q(
      `INSERT INTO posts (
        id, author_id, body, reply_to_id, root_id, topic_slug, quote_text, quote_citation, image_url,
        word_count, listed, removed, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 1, 0, ?)`,
      [
        post.id,
        post.authorId,
        post.text,
        post.replyToId,
        post.rootId,
        post.topicSlug,
        post.source?.text || null,
        post.source?.citation || null,
        countWords(post.text),
        created,
      ],
    );
    if (post.liked) await react("elena", post.id, "like", created);
    if (post.reposted) await react("elena", post.id, "repost", created);
    if (post.bookmarked) await react("elena", post.id, "bookmark", created);
    if (post.wellArguedByMe) await react("elena", post.id, "well_argued", created);
  }

  const directory = users.filter((user) => user.id !== "elena");
  for (const post of posts) {
    if (post.replyToId) continue;
    let added = 0;
    for (const user of directory) {
      if (user.id === post.authorId) continue;
      await react(user.id, post.id, "like", stamped);
      added += 1;
      if (added === 3) break;
    }
  }
  await react("samuel", "p1", "repost", stamped);
  await react("noah", "p4", "repost", stamped);
  await react("fatima", "p1", "like", stamped);
  await react("linh", "p1", "like", stamped);
  await react("david", "p1", "well_argued", stamped);
  await react("fatima", "p1", "well_argued", stamped);

  for (const user of users) {
    if (!SEALED.has(user.id)) continue;
    const post = posts.find((item) => item.authorId === user.id && !item.replyToId);
    if (!post) continue;
    const seen = new Set();
    let picked = 0;
    for (const other of users) {
      if (other.id === user.id) continue;
      const tradition = traditionFromWorldview(other.worldview);
      if (!tradition || tradition === traditionFromWorldview(user.worldview) || seen.has(tradition)) continue;
      seen.add(tradition);
      await react(other.id, post.id, "well_argued", stamped);
      picked += 1;
      if (picked === 3) break;
    }
  }

  for (const user of users) {
    if (user.followedByMe) {
      await q(
        "INSERT INTO follows (follower_id, followee_id, created_at) VALUES ('elena', ?, ?) ON CONFLICT DO NOTHING",
        [user.id, stamped],
      );
    }
    if (user.followsYou) {
      await q(
        "INSERT INTO follows (follower_id, followee_id, created_at) VALUES (?, 'elena', ?) ON CONFLICT DO NOTHING",
        [user.id, stamped],
      );
    }
  }

  const strikeAt = new Date(Date.now() - (36 * 3600000)).toISOString();
  await q(
    `INSERT INTO strikes (id, user_id, source, offending_text, reason, created_at)
     VALUES ('seed-strike-elena', 'elena', 'reply', ?, ?, ?)`,
    [
      "This reading is bullshit.",
      "Curse words aren't allowed. Each one is a strike, including disguised spellings.",
      strikeAt,
    ],
  );
  await q(
    `INSERT INTO account_events (id, user_id, actor_id, type, detail, created_at)
     VALUES ('seed-event-elena', 'elena', 'elena', 'strike', ?, ?)`,
    ["Curse word in a reply that was not published.", strikeAt],
  );

  for (const item of notifications) {
    const actor = users.find((user) => user.id === item.userId);
    const post = posts.find((entry) => entry.id === item.postId);
    const created = (item.type === "strike" ? ago("8m") : ago(item.time)).toISOString();
    const title = item.type === "strike"
      ? "Strike 1 of 3 — profanity"
      : item.type === "reply"
        ? `${actor.name} replied to your post`
        : item.type === "like"
          ? `${actor.name} liked your post`
          : item.type === "repost"
            ? `${actor.name} reposted your post`
            : `${actor.name} followed you`;
    const body = item.type === "strike"
      ? "A reply was removed because it contained a curse word. AI moderation applies this to language, not to beliefs."
      : (post?.text || "").slice(0, 180);
    const href = item.type === "strike"
      ? "/rules#clean-language"
      : item.type === "follow"
        ? `/profile/${actor.handle}`
        : `/post/${post?.rootId || item.postId || ""}`;
    await q(
      `INSERT INTO notifications (id, user_id, type, actor_id, post_id, title, body, href, read_at, created_at)
       VALUES (?, 'elena', ?, ?, ?, ?, ?, ?, ?, ?)`,
      [item.id, item.type, item.userId || null, item.postId || null, title, body, href, item.read ? created : null, created],
    );
  }

  for (const conversation of conversations) {
    const rendered = conversation.messages.map((message) => ({
      ...message,
      created: new Date(ago(message.time).getTime() + message.id.charCodeAt(1)).toISOString(),
    }));
    await q("INSERT INTO conversations (id, created_at) VALUES (?, ?)", [conversation.id, rendered[0].created]);
    const elenaRead = conversation.unread
      ? rendered[rendered.length - 2]?.created || new Date(new Date(rendered.at(-1).created).getTime() - 1000).toISOString()
      : stamped;
    await q(
      "INSERT INTO conversation_members (conversation_id, user_id, last_read_at) VALUES (?, 'elena', ?)",
      [conversation.id, elenaRead],
    );
    await q(
      "INSERT INTO conversation_members (conversation_id, user_id, last_read_at) VALUES (?, ?, ?)",
      [conversation.id, conversation.participantId, stamped],
    );
    for (const message of rendered) {
      await q(
        "INSERT INTO messages (id, conversation_id, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?)",
        [message.id, conversation.id, message.senderId, message.text, message.created],
      );
    }
  }

  for (const user of users) {
    const target = user.id === "elena" ? 38 : SEALED.has(user.id) ? policy.seal.posts : 0;
    if (!target) continue;
    let have = Number((await one(
      "SELECT COUNT(*) AS n FROM posts WHERE author_id = ? AND removed = 0 AND word_count >= ?",
      [user.id, policy.seal.minWords],
    )).n);
    let index = 0;
    while (have < target && index < 80) {
      index += 1;
      const body = historyBody(index);
      const id = `hist-${user.id}-${index}`;
      const created = new Date(Date.now() - (30 + index) * 86400000).toISOString();
      await q(
        `INSERT INTO posts (
          id, author_id, body, reply_to_id, root_id, topic_slug, quote_text, quote_citation, image_url,
          word_count, listed, removed, created_at
        ) VALUES (?, ?, ?, NULL, ?, NULL, NULL, NULL, NULL, ?, 0, 0, ?)`,
        [id, user.id, body, id, countWords(body), created],
      );
      have += 1;
    }
  }

  console.log(`Seeded local demo data. Sample login: elenavoss@discusr.example / ${password}`);
  console.log("Ops review: ops@discusr.example with the same password. Local development only.");
  return { seeded: true };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const { migrate } = await import("./schema.js");
  await migrate();
  await seedIfEmpty({ force: process.argv.includes("--force") });
}
