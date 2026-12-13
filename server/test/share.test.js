import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import { facebookShareUrl, postUrl, shareDescription, smsShareUrl, xShareUrl } from "../../src/share.js";

const dir = mkdtempSync(path.join(tmpdir(), "discusr-share-"));
process.env.DISCUSR_DB = path.join(dir, "share.db");
process.env.DISCUSR_DATA_DIR = dir;
process.env.DISCUSR_SKIP_SEED = "1";
process.env.NODE_ENV = "test";
process.env.SCRYPT_N = "1024";
delete process.env.DATABASE_URL;
delete process.env.MODERATION_API_KEY;
delete process.env.ADMIN_EMAIL;
delete process.env.ADMIN_PASSWORD;

const { createApp } = await import("../app.js");

let server;
let base;
let closeApp;

function client() {
  let cookie = "";
  return {
    async fetch(pathname, { method = "GET", body } = {}) {
      const response = await fetch(`${base}${pathname}`, {
        method,
        headers: {
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
          ...(cookie ? { cookie } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const cookies = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
      for (const entry of cookies) {
        const pair = entry.split(";")[0];
        if (pair.startsWith("discusr_session=")) cookie = pair;
      }
      const text = await response.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      return { status: response.status, json, text };
    },
  };
}

before(async () => {
  const created = await createApp();
  closeApp = created.close;
  server = created.app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (closeApp) await closeApp();
});

test("share links use the public Discusr post URL", () => {
  const post = { id: "post-1", rootId: "post-1", text: "Grace and peace to all." };
  const url = postUrl(post);
  assert.equal(url, "https://discusr.com/post/post-1");
  const reply = { id: "reply-1", rootId: "post-1", replyToId: "post-1", text: "A reply." };
  assert.equal(postUrl(reply), "https://discusr.com/post/post-1");
  assert.equal(
    facebookShareUrl(url),
    "https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fdiscusr.com%2Fpost%2Fpost-1",
  );
  assert.match(xShareUrl("Grace and peace", url), /^https:\/\/x\.com\/intent\/post\?text=/);
  assert.match(xShareUrl("Grace and peace", url), /url=https%3A%2F%2Fdiscusr\.com%2Fpost%2Fpost-1/);
  assert.match(smsShareUrl("Grace and peace", url), /^sms:\?&body=/);
  assert.match(smsShareUrl("Grace and peace", url), /Grace%20and%20peace/);
  assert.equal(shareDescription("A careful <argument> about \"grace\".", "Ada <Voss>"), "A careful <argument> about \"grace\". — Ada <Voss>");
});

test("a post page renders Open Graph and Twitter card tags", async () => {
  const api = client();
  const stamp = `${Date.now().toString(36)}${Math.random().toString(16).slice(2, 6)}`;
  const signup = await api.fetch("/api/auth/signup", {
    method: "POST",
    body: {
      name: "Ada <Voss>",
      handle: `ada${stamp}`.replace(/[^a-z0-9]/g, "").slice(0, 20),
      email: `ada${stamp}@example.com`,
      password: "correct-horse",
      worldview: "Christianity",
      ageConfirmed: true,
    },
  });
  assert.equal(signup.status, 201, JSON.stringify(signup.json));
  const text = "A careful <argument> about grace and the people who hold it.";
  const posted = await api.fetch("/api/posts", { method: "POST", body: { text } });
  assert.equal(posted.status, 201, JSON.stringify(posted.json));
  const page = await fetch(`${base}/post/${posted.json.post.id}`);
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.match(html, /property="og:title" content="Discusr"/);
  assert.match(html, /property="og:description" content="A careful &lt;argument&gt; about grace and the people who hold it\. — Ada &lt;Voss&gt;"/);
  assert.match(html, new RegExp(`property="og:url" content="https://discusr.com/post/${posted.json.post.id}"`));
  assert.match(html, /property="og:image" content="https:\/\/discusr.com\/og.png"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.match(html, /name="twitter:title" content="Discusr"/);
  assert.match(html, /name="twitter:description" content="A careful &lt;argument&gt; about grace and the people who hold it\. — Ada &lt;Voss&gt;"/);
  assert.match(html, /name="twitter:image" content="https:\/\/discusr.com\/og.png"/);
  const missing = await fetch(`${base}/post/missing-post`);
  const plain = await missing.text();
  assert.equal(missing.status, 200);
  assert.doesNotMatch(plain, /og:title/);
  assert.doesNotMatch(plain, /A careful/);
});
