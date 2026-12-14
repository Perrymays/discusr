import { one, q } from "./db.js";
import { stripeEnabled } from "./billing.js";
import { policy, permissionsFor, sealLimits } from "./policy.js";
import { presentPlan } from "../src/plans.js";

function relativeTime(iso, now = Date.now()) {
  const delta = Math.max(0, now - new Date(iso).getTime());
  const minutes = Math.floor(delta / 60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(delta / 3600000);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(delta / 86400000);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function joinedLabel(iso) {
  return new Date(iso).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

function on(value) {
  return Number(value) === 1;
}

async function loadGraph(viewerId) {
  const [userRows, postRows, reactionRows, boostRows, followRows, strikeRows] = await Promise.all([
    q("SELECT * FROM users"),
    q("SELECT * FROM posts WHERE removed = 0"),
    q("SELECT user_id, post_id, kind FROM reactions"),
    q("SELECT user_id, post_id, created_at FROM boosts"),
    q("SELECT follower_id, followee_id FROM follows"),
    q("SELECT user_id, created_at, resolved_at FROM strikes"),
  ]);

  const counts = { like: new Map(), repost: new Map(), bookmark: new Map(), well_argued: new Map() };
  const mine = { like: new Set(), repost: new Set(), bookmark: new Set(), well_argued: new Set() };
  const wellByPost = new Map();
  const boostCount = new Map();
  const boostedByMe = new Set();
  for (const boost of boostRows) {
    boostCount.set(boost.post_id, (boostCount.get(boost.post_id) || 0) + 1);
    if (viewerId && boost.user_id === viewerId) boostedByMe.add(boost.post_id);
  }
  for (const reaction of reactionRows) {
    if (!counts[reaction.kind]) continue;
    counts[reaction.kind].set(reaction.post_id, (counts[reaction.kind].get(reaction.post_id) || 0) + 1);
    if (viewerId && reaction.user_id === viewerId) mine[reaction.kind].add(reaction.post_id);
    if (reaction.kind === "well_argued") {
      const list = wellByPost.get(reaction.post_id) || [];
      list.push(reaction.user_id);
      wellByPost.set(reaction.post_id, list);
    }
  }

  const followerCount = new Map();
  const followingCount = new Map();
  const followedByMe = new Set();
  const followsYou = new Set();
  for (const row of followRows) {
    followerCount.set(row.followee_id, (followerCount.get(row.followee_id) || 0) + 1);
    followingCount.set(row.follower_id, (followingCount.get(row.follower_id) || 0) + 1);
    if (viewerId && row.follower_id === viewerId) followedByMe.add(row.followee_id);
    if (viewerId && row.followee_id === viewerId) followsYou.add(row.follower_id);
  }

  const activeStrikes = new Map();
  const lastStrikeAt = new Map();
  for (const strike of strikeRows) {
    const at = new Date(strike.created_at).getTime();
    lastStrikeAt.set(strike.user_id, Math.max(lastStrikeAt.get(strike.user_id) || 0, at));
    if (!strike.resolved_at) activeStrikes.set(strike.user_id, (activeStrikes.get(strike.user_id) || 0) + 1);
  }

  const postsByAuthor = new Map();
  const livePostIds = new Set();
  for (const post of postRows) {
    livePostIds.add(post.id);
    const list = postsByAuthor.get(post.author_id) || [];
    list.push(post);
    postsByAuthor.set(post.author_id, list);
  }
  const pinnedByAuthor = new Map();
  for (const user of userRows) {
    if (user.pinned_post_id && livePostIds.has(user.pinned_post_id)) {
      pinnedByAuthor.set(user.id, user.pinned_post_id);
    }
  }

  const traditionByUser = new Map(userRows.map((user) => [user.id, user.tradition || ""]));
  const graph = {
    userRows,
    postRows,
    counts,
    mine,
    boostRows,
    boostCount,
    boostedByMe,
    pinnedByAuthor,
    wellByPost,
    followerCount,
    followingCount,
    followedByMe,
    followsYou,
    activeStrikes,
    lastStrikeAt,
    postsByAuthor,
    traditionByUser,
    seals: new Map(),
  };
  const now = Date.now();
  for (const user of userRows) graph.seals.set(user.id, computeSeal(user, graph, now));
  return graph;
}

export function computeSeal(user, graph, now = Date.now()) {
  const limits = sealLimits();
  const accountDays = Math.max(0, Math.floor((now - new Date(user.created_at).getTime()) / 86400000));
  const last = graph.lastStrikeAt.get(user.id) || 0;
  const cleanDays = last ? Math.max(0, Math.floor((now - last) / 86400000)) : accountDays;
  const posts = (graph.postsByAuthor.get(user.id) || []).filter((post) => Number(post.word_count) >= limits.minWords).length;
  const traditions = new Set();
  for (const post of graph.postsByAuthor.get(user.id) || []) {
    for (const actorId of graph.wellByPost.get(post.id) || []) {
      const tradition = graph.traditionByUser.get(actorId);
      if (tradition && tradition !== user.tradition) traditions.add(tradition);
    }
  }
  const eligible = user.status === "active" || user.status === "reinstated";
  const earned = eligible
    && accountDays >= limits.accountDays
    && cleanDays >= limits.cleanDays
    && posts >= limits.posts
    && traditions.size >= limits.traditions;
  return { earned, stats: { accountDays, cleanDays, posts, traditions: traditions.size } };
}

export function presentUser(user, viewer, graph) {
  const isSelf = Boolean(viewer && viewer.id === user.id);
  const seal = graph.seals.get(user.id);
  const base = {
    id: user.id,
    name: user.name,
    handle: user.handle,
    initials: user.initials,
    color: user.color,
    worldview: user.worldview,
    bio: user.bio,
    location: user.location,
    website: user.website || "",
    joined: joinedLabel(user.created_at),
    followers: graph.followerCount.get(user.id) || 0,
    followingCount: graph.followingCount.get(user.id) || 0,
    isSelf,
    followedByMe: graph.followedByMe.has(user.id),
    followsYou: graph.followsYou.has(user.id),
    banner: user.banner,
    bannerImage: user.banner_url || null,
    photo: user.avatar_url || null,
    seal: Boolean(seal?.earned) && Number(user.gold_seal) !== 1,
    sealGold: Number(user.gold_seal) === 1,
    listed: on(user.listed),
    sealStats: isSelf ? seal?.stats || null : null,
  };
  if (!isSelf) return base;
  return {
    ...base,
    strikes: graph.activeStrikes.get(user.id) || 0,
    strikeLimit: policy.strikeLimit,
    status: user.status,
    statusNote: user.status_note || "",
    email: user.email,
    emailVerified: Boolean(user.email_verified_at),
    showFaithTag: on(user.show_faith_tag),
    isAdmin: on(user.is_admin),
    permissions: permissionsFor(user),
    plan: presentPlan(user),
  };
}

export function presentPost(post, viewerId, graph) {
  const id = post.id;
  return {
    id,
    authorId: post.author_id,
    text: post.body,
    time: relativeTime(post.created_at),
    sort: new Date(post.created_at).getTime(),
    likes: graph.counts.like.get(id) || 0,
    reposts: graph.counts.repost.get(id) || 0,
    bookmarks: graph.counts.bookmark.get(id) || 0,
    wellArgued: graph.counts.well_argued.get(id) || 0,
    boosts: graph.boostCount.get(id) || 0,
    liked: graph.mine.like.has(id),
    reposted: graph.mine.repost.has(id),
    bookmarked: graph.mine.bookmark.has(id),
    wellArguedByMe: graph.mine.well_argued.has(id),
    boosted: graph.boostedByMe.has(id),
    edited: Boolean(post.edited_at),
    pinned: graph.pinnedByAuthor.get(post.author_id) === id,
    replyToId: post.reply_to_id,
    rootId: post.root_id,
    topicSlug: post.topic_slug,
    source: post.quote_text ? { text: post.quote_text, citation: post.quote_citation || "Source" } : null,
    image: post.image_url || null,
  };
}

async function loadNotifications(userId) {
  const rows = await q("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 100", [userId]);
  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    userId: row.actor_id,
    postId: row.post_id,
    title: row.title,
    body: row.body,
    href: row.href,
    time: relativeTime(row.created_at),
    read: Boolean(row.read_at),
  }));
}

async function loadConversations(userId) {
  const memberships = await q("SELECT conversation_id, last_read_at FROM conversation_members WHERE user_id = ?", [userId]);
  if (!memberships.length) return [];
  const ids = memberships.map((row) => row.conversation_id);
  const marks = ids.map(() => "?").join(", ");
  const [memberRows, messageRows] = await Promise.all([
    q(
      `SELECT conversation_id, user_id FROM conversation_members WHERE conversation_id IN (${marks}) AND user_id != ?`,
      [...ids, userId],
    ),
    q(`SELECT * FROM messages WHERE conversation_id IN (${marks}) ORDER BY created_at ASC`, ids),
  ]);
  const othersByConversation = new Map();
  for (const row of memberRows) {
    if (!othersByConversation.has(row.conversation_id)) othersByConversation.set(row.conversation_id, row.user_id);
  }
  const messagesByConversation = new Map();
  for (const message of messageRows) {
    const list = messagesByConversation.get(message.conversation_id) || [];
    list.push(message);
    messagesByConversation.set(message.conversation_id, list);
  }
  const conversations = memberships.map((membership) => {
    const messages = messagesByConversation.get(membership.conversation_id) || [];
    const lastRead = membership.last_read_at || "";
    return {
      id: membership.conversation_id,
      participantId: othersByConversation.get(membership.conversation_id) || null,
      unread: messages.filter((message) => message.sender_id !== userId && message.created_at > lastRead).length,
      updatedAt: messages.at(-1)?.created_at || "",
      messages: messages.map((message) => ({
        id: message.id,
        senderId: message.sender_id,
        text: message.body,
        time: relativeTime(message.created_at),
      })),
    };
  });
  conversations.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  return conversations;
}

export async function bootstrapFor(viewer) {
  const graph = await loadGraph(viewer?.id || null);
  const visibleUsers = graph.userRows
    .filter((user) => on(user.listed) || Number(user.gold_seal) === 1 || (viewer && user.id === viewer.id))
    .map((user) => presentUser(user, viewer, graph));
  const posts = graph.postRows
    .filter((post) => on(post.listed))
    .map((post) => presentPost(post, viewer?.id || null, graph))
    .sort((a, b) => b.sort - a.sort);
  const visibleIds = new Set(posts.map((post) => post.id));
  const boosts = graph.boostRows
    .filter((row) => visibleIds.has(row.post_id))
    .map((row) => ({
      userId: row.user_id,
      postId: row.post_id,
      sort: new Date(row.created_at).getTime(),
    }));
  const self = viewer ? presentUser(graph.userRows.find((user) => user.id === viewer.id), viewer, graph) : null;
  const users = self && !visibleUsers.some((user) => user.id === self.id) ? [self, ...visibleUsers] : visibleUsers;
  return {
    self,
    users,
    posts,
    boosts,
    notifications: viewer ? await loadNotifications(viewer.id) : [],
    conversations: viewer ? await loadConversations(viewer.id) : [],
    sealLimits: sealLimits(),
    strikeLimit: policy.strikeLimit,
    billing: { enabled: stripeEnabled() },
  };
}

export async function presentOnePost(id, viewerId) {
  const post = await one("SELECT * FROM posts WHERE id = ? AND removed = 0", [id]);
  if (!post || !on(post.listed)) return null;
  const reactionRows = await q("SELECT user_id, kind FROM reactions WHERE post_id = ?", [id]);
  const counts = { like: 0, repost: 0, bookmark: 0, well_argued: 0 };
  const mine = { like: false, repost: false, bookmark: false, well_argued: false };
  for (const row of reactionRows) {
    if (Object.prototype.hasOwnProperty.call(counts, row.kind)) counts[row.kind] += 1;
    if (viewerId && row.user_id === viewerId && Object.prototype.hasOwnProperty.call(mine, row.kind)) mine[row.kind] = true;
  }
  const boostRow = await one("SELECT COUNT(*) AS n FROM boosts WHERE post_id = ?", [id]);
  const mineBoost = viewerId
    ? await one("SELECT user_id FROM boosts WHERE post_id = ? AND user_id = ?", [id, viewerId])
    : null;
  const author = await one("SELECT pinned_post_id FROM users WHERE id = ?", [post.author_id]);
  return {
    id: post.id,
    authorId: post.author_id,
    text: post.body,
    time: relativeTime(post.created_at),
    sort: new Date(post.created_at).getTime(),
    likes: counts.like,
    reposts: counts.repost,
    bookmarks: counts.bookmark,
    wellArgued: counts.well_argued,
    boosts: Number(boostRow?.n || 0),
    liked: mine.like,
    reposted: mine.repost,
    bookmarked: mine.bookmark,
    wellArguedByMe: mine.well_argued,
    boosted: Boolean(mineBoost),
    edited: Boolean(post.edited_at),
    pinned: author?.pinned_post_id === post.id,
    replyToId: post.reply_to_id,
    rootId: post.root_id,
    topicSlug: post.topic_slug,
    source: post.quote_text ? { text: post.quote_text, citation: post.quote_citation || "Source" } : null,
    image: post.image_url || null,
  };
}

export async function presentPostById(id, viewerId) {
  return presentOnePost(id, viewerId);
}

export async function presentFollowState(viewer, targetId) {
  const graph = await loadGraph(viewer?.id || null);
  const target = graph.userRows.find((row) => row.id === targetId);
  const self = graph.userRows.find((row) => row.id === viewer?.id);
  return {
    user: target ? presentUser(target, viewer, graph) : null,
    self: self ? presentUser(self, viewer, graph) : null,
  };
}

export async function presentUserById(id, viewer) {
  const graph = await loadGraph(viewer?.id || null);
  const user = graph.userRows.find((row) => row.id === id);
  return user ? presentUser(user, viewer, graph) : null;
}

export async function searchContent(viewer, query) {
  const needle = String(query || "").trim().toLowerCase().slice(0, 80);
  if (!needle) return { users: [], posts: [] };
  const like = `%${needle.replace(/[\\%_]/g, "")}%`;
  const userIds = await q(
    `SELECT id FROM users WHERE listed = 1 AND (
      LOWER(name) LIKE ? OR LOWER(handle) LIKE ? OR LOWER(worldview) LIKE ? OR LOWER(bio) LIKE ?
    ) LIMIT 20`,
    [like, like, like, like],
  );
  const postIds = await q(
    `SELECT id FROM posts WHERE listed = 1 AND removed = 0 AND LOWER(body) LIKE ? ORDER BY created_at DESC LIMIT 30`,
    [like],
  );
  const graph = await loadGraph(viewer?.id || null);
  return {
    users: userIds.map((row) => graph.userRows.find((user) => user.id === row.id)).filter(Boolean).map((user) => presentUser(user, viewer, graph)),
    posts: postIds.map((row) => graph.postRows.find((post) => post.id === row.id)).filter(Boolean).map((post) => presentPost(post, viewer?.id || null, graph)),
  };
}
