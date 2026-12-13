export const PUBLIC_ORIGIN = "https://discusr.com";
export const SHARE_IMAGE = `${PUBLIC_ORIGIN}/og.png`;

export function postUrl(post) {
  const id = post?.rootId && post.rootId !== post.id ? post.rootId : post?.id;
  return `${PUBLIC_ORIGIN}/post/${id}`;
}

export function shareExcerpt(text, limit = 140) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= limit) return clean;
  return `${clean.slice(0, limit - 1).trimEnd()}…`;
}

export function shareDescription(text, authorName) {
  const excerpt = shareExcerpt(text, 180);
  const name = String(authorName || "").trim();
  if (excerpt && name) return `${excerpt} — ${name}`;
  return excerpt || name || "A discussion on Discusr.";
}

export function facebookShareUrl(url) {
  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
}

export function xShareUrl(excerpt, url) {
  return `https://x.com/intent/post?text=${encodeURIComponent(excerpt)}&url=${encodeURIComponent(url)}`;
}

export function smsShareUrl(excerpt, url) {
  const body = [excerpt, url].filter(Boolean).join(" ");
  return `sms:?&body=${encodeURIComponent(body)}`;
}
