export function cx(...parts) {
  return parts.filter(Boolean).join(" ");
}

export function formatCount(n) {
  const value = Math.max(0, Number(n) || 0);
  if (value < 10000) return value.toLocaleString("en-US");
  if (value < 1_000_000) {
    const thousands = value / 1000;
    const rounded = thousands < 10 ? thousands.toFixed(1).replace(/\.0$/, "") : String(Math.round(thousands));
    return `${rounded}k`;
  }
  return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}m`;
}

export function userById(users, id) {
  return users.find((user) => user.id === id) || null;
}

export function userByHandle(users, handle) {
  const key = String(handle || "").replace(/^@/, "").toLowerCase();
  return users.find((user) => user.handle === key) || null;
}

export function timelineEntries({ posts, boosts = [], users = [], tab, followedIds }) {
  const originals = posts
    .filter((post) => !post.replyToId)
    .filter((post) => tab !== "following" || followedIds.has(post.authorId))
    .map((post) => ({ key: post.id, post, boostBy: null, sort: post.sort }));
  if (tab !== "following") return originals.sort((a, b) => b.sort - a.sort);
  const postById = new Map(posts.map((post) => [post.id, post]));
  const people = new Map(users.map((user) => [user.id, user]));
  const boosted = [];
  for (const boost of boosts) {
    if (!followedIds.has(boost.userId)) continue;
    const post = postById.get(boost.postId);
    if (!post) continue;
    boosted.push({
      key: `boost:${boost.userId}:${boost.postId}`,
      post,
      boostBy: people.get(boost.userId) || null,
      sort: boost.sort,
    });
  }
  return [...originals, ...boosted].sort((a, b) => b.sort - a.sort);
}

export function profileEntries({ posts, boosts = [], user, tab }) {
  if (!user) return [];
  const ownBoosts = boosts.filter((boost) => boost.userId === user.id);
  const boostSort = new Map(ownBoosts.map((boost) => [boost.postId, boost.sort]));
  if (tab === "replies") {
    return posts
      .filter((post) => post.authorId === user.id && post.replyToId)
      .sort((a, b) => b.sort - a.sort)
      .map((post) => ({ key: post.id, post, boostBy: null }));
  }
  const own = posts
    .filter((post) => post.authorId === user.id && !post.replyToId)
    .map((post) => ({
      key: post.id,
      post,
      boostBy: boostSort.has(post.id) ? user : null,
      sort: Math.max(post.sort, boostSort.get(post.id) || 0),
    }));
  const postById = new Map(posts.map((post) => [post.id, post]));
  const others = [];
  for (const boost of ownBoosts) {
    const post = postById.get(boost.postId);
    if (!post || post.authorId === user.id) continue;
    others.push({
      key: `boost:${boost.postId}`,
      post,
      boostBy: user,
      sort: boost.sort,
    });
  }
  const list = [...own, ...others].sort((a, b) => b.sort - a.sort);
  const pinned = posts.find((post) => post.pinned && post.authorId === user.id);
  if (!pinned) return list;
  const carried = list.find((item) => item.post.id === pinned.id);
  const rest = list.filter((item) => item.post.id !== pinned.id);
  return [{ key: `pin:${pinned.id}`, post: pinned, boostBy: carried?.boostBy || null }, ...rest];
}

export function descendantCount(posts, id) {
  const post = posts.find((item) => item.id === id);
  if (!post) return 0;
  if (!post.replyToId) return posts.filter((item) => item.rootId === id && item.id !== id).length;
  return posts.filter((item) => item.replyToId === id).length;
}

export const ui = {
  canvas: "bg-white text-[#0f1419] dark:bg-black dark:text-[#e7e9ea]",
  muted: "text-[#536471] dark:text-[#71767b]",
  line: "border-[#eff3f4] dark:border-[#2f3336]",
  hover: "hover:bg-[#f7f9f9] active:bg-[#e7eced] dark:hover:bg-white/[0.04] dark:active:bg-white/[0.1]",
  soft: "bg-[#f7f9f9] dark:bg-[#16181c]",
  accent: "text-[#0f6e6b] dark:text-[#8ee0d8]",
  accentBg: "bg-[#0f6e6b] text-white hover:bg-[#0c5c59] active:bg-[#094844]",
  fill: "bg-[#0f1419] text-white active:bg-[#2a3238] dark:bg-white dark:text-black dark:active:bg-[#d7dbdf]",
};
