import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const rules = readFileSync(path.join(root, "src/content/community-rules.md"), "utf8");

const HEADING_IDS = {
  "2. Clean language and the strike system": "clean-language",
  "7. How moderation works": "moderation",
  "8. Appeals": "appeals",
};

test("community rules keep the in-app anchors and the published text", () => {
  assert.match(rules, /^# Discusr Community Rules/m);
  assert.match(rules, /Updated December 12, 2026/);
  assert.match(rules, /at least 16/);
  assert.match(rules, /Reinstated:\*\* No violation\(s\) found/);
  assert.match(rules, /Restricted:\*\* Violation found/);
  assert.match(rules, /Deactivated:\*\* Egregious violation or habitual violations/);
  assert.doesNotMatch(rules, /Open decisions/i);
  assert.doesNotMatch(rules, /to be defined/i);
  assert.doesNotMatch(rules, /Suggested/i);
  for (const heading of Object.keys(HEADING_IDS)) {
    assert.match(rules, new RegExp(`^## ${heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "m"));
  }
});
