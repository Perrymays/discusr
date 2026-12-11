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
  hover: "hover:bg-[#f7f9f9] dark:hover:bg-white/[0.04]",
  soft: "bg-[#f7f9f9] dark:bg-[#16181c]",
  accent: "text-[#0f6e6b] dark:text-[#8ee0d8]",
  accentBg: "bg-[#0f6e6b] text-white hover:bg-[#0c5c59]",
  fill: "bg-[#0f1419] text-white dark:bg-white dark:text-black",
};
