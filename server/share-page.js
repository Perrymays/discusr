import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";
import { one } from "./db.js";
import { SHARE_IMAGE, postUrl, shareDescription } from "../src/share.js";

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function indexFile() {
  if (config.isProd) return path.join(config.root, "dist", "index.html");
  return path.join(config.root, "index.html");
}

export async function loadPostShare(id) {
  const post = await one(
    "SELECT id, body, author_id, root_id, removed, listed FROM posts WHERE id = ?",
    [String(id || "")],
  );
  if (!post || Number(post.removed) === 1 || Number(post.listed) === 0) return null;
  const author = await one("SELECT name FROM users WHERE id = ?", [post.author_id]);
  return { post, authorName: author?.name || "" };
}

export function shareMetaTags({ id, description }) {
  const url = postUrl({ id, rootId: id });
  const safeDescription = escapeHtml(description);
  const safeUrl = escapeHtml(url);
  const image = escapeHtml(SHARE_IMAGE);
  return [
    `<meta property="og:type" content="article" />`,
    `<meta property="og:site_name" content="Discusr" />`,
    `<meta property="og:title" content="Discusr" />`,
    `<meta property="og:description" content="${safeDescription}" />`,
    `<meta property="og:url" content="${safeUrl}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:alt" content="Discusr" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="Discusr" />`,
    `<meta name="twitter:description" content="${safeDescription}" />`,
    `<meta name="twitter:image" content="${image}" />`,
  ].join("\n    ");
}

export async function postPageHtml(id) {
  const file = indexFile();
  const html = fs.readFileSync(file, "utf8");
  const share = await loadPostShare(id);
  if (!share) return html;
  const description = shareDescription(share.post.body, share.authorName);
  const tags = shareMetaTags({ id: share.post.id, description });
  const described = html.replace(
    /<meta\s+name="description"[\s\S]*?\/>/,
    `<meta name="description" content="${escapeHtml(description)}" />`,
  );
  if (described.includes("og:title")) return described;
  return described.replace("</head>", `    ${tags}\n  </head>`);
}
