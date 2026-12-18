import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const composer = readFileSync(path.join(root, "src/components/Composer.jsx"), "utf8");
const html = readFileSync(path.join(root, "index.html"), "utf8");

test("phone composer writing area fills the visible screen and still scrolls", () => {
  assert.match(composer, /usePhoneComposerFrame/);
  assert.match(composer, /visualViewport/);
  assert.match(composer, /max-md:fixed/);
  assert.match(composer, /max-md:h-\[100dvh\]/);
  assert.match(composer, /max-md:flex-1/);
  assert.match(composer, /max-md:h-full/);
  assert.match(composer, /max-md:min-h-0/);
  assert.match(composer, /max-md:overflow-y-auto/);
  assert.match(composer, /"composer-sheet"/);
  assert.match(composer, /data-testid="composer-input"/);
  assert.match(html, /interactive-widget=resizes-content/);
});

test("phone composer keeps Cancel, Post, and the counter above the keyboard", () => {
  assert.match(composer, />Cancel</);
  assert.match(composer, /data-testid="post-submit"/);
  assert.match(composer, /<WordMeter /);
  assert.match(composer, /keyboard > 80/);
  assert.match(composer, /env\(safe-area-inset-bottom\)/);
  assert.match(composer, /md:flex md:min-h-0 md:flex-col/);
  assert.match(composer, /max-md:fixed/);
  assert.doesNotMatch(composer, /(?<!max-)md:fixed/);
});

test("composer length limits are unchanged", () => {
  assert.match(composer, /self\?\.plan\?\.characters \|\| FREE_CHAR_LIMIT/);
  assert.match(composer, /chars > limit/);
  assert.match(composer, /words > FREE_WORD_LIMIT/);
});
