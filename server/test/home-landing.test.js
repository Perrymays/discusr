import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const home = readFileSync(path.join(root, "src/pages/Home.jsx"), "utf8");
const app = readFileSync(path.join(root, "src/App.jsx"), "utf8");
const composer = readFileSync(path.join(root, "src/components/HomeComposer.jsx"), "utf8");

test("signed-out home is an X-style landing, not the feed", () => {
  assert.match(home, /Faith, discussed\./);
  assert.match(home, /Join the conversation today\./);
  assert.match(home, /Create account/);
  assert.match(home, /Already have an account\?/);
  assert.match(home, /Sign in/);
  assert.match(home, /to="\/signup"/);
  assert.match(home, /to="\/login"/);
  assert.match(home, /to="\/about"/);
  assert.match(home, /to="\/rules"/);
  assert.match(home, /to="\/pricing"/);
  assert.match(home, /to="\/explore"/);
  assert.match(home, /if \(!self\) return <GuestHome/);
  assert.match(app, /guestHome/);
  assert.match(app, /pathname === "\/" && !self/);
});

test("signed-in home has the avatar menu, centered logo, tabs, and an inline composer", () => {
  assert.match(home, /Open menu/);
  assert.match(home, /setDrawerOpen\(true\)/);
  assert.match(home, /aria-label="Feed"/);
  assert.match(composer, /What's on your mind\?/);
  assert.match(composer, /data-testid="home-post"/);
  assert.match(composer, /idle="Post"/);
  assert.match(composer, /pending="Posting…"/);
  assert.match(composer, /aria-busy=\{posting\}/);
  assert.doesNotMatch(home, /MenuButton/);
});
