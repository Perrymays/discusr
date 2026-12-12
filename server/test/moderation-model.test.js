import assert from "node:assert/strict";
import test from "node:test";

delete process.env.MODERATION_API_KEY;
delete process.env.MODERATION_MODEL;
delete process.env.MODERATION_VISION_MODEL;
delete process.env.MODERATION_REASONING_EFFORT;
delete process.env.MODERATION_API_URL;
delete process.env.MODERATION_TIMEOUT_MS;

const {
  DEFAULT_MODERATION_MODEL,
  DEFAULT_MODERATION_URL,
  evaluateModeration,
  moderationChatBody,
  moderationTimeoutMs,
  textModel,
  visionModelName,
} = await import("../moderate.js");

test("gpt-6-luna is the default and reasoning models send reasoning_effort", async () => {
  assert.equal(DEFAULT_MODERATION_MODEL, "gpt-6-luna");
  assert.equal(textModel(), "gpt-6-luna");
  assert.equal(visionModelName(), "gpt-6-luna");
  assert.equal(moderationTimeoutMs(), 15000);

  const luna = moderationChatBody({ model: "gpt-6-luna", messages: [] });
  assert.equal(luna.reasoning_effort, "none");
  assert.equal(luna.max_completion_tokens, 4096);
  assert.equal(luna.max_tokens, undefined);
  assert.equal("temperature" in luna, false);

  const five = moderationChatBody({ model: "gpt-5-mini", messages: [] });
  assert.equal(five.reasoning_effort, "none");
  assert.ok(five.max_completion_tokens >= 1024);

  const mini = moderationChatBody({ model: "gpt-4o-mini", messages: [] });
  assert.equal(mini.reasoning_effort, undefined);
  assert.equal(mini.temperature, 0);
  assert.equal(mini.max_completion_tokens, undefined);
  assert.equal(mini.max_tokens, undefined);

  process.env.MODERATION_REASONING_EFFORT = "low";
  process.env.MODERATION_TIMEOUT_MS = "12000";
  process.env.MODERATION_VISION_MODEL = "gpt-6-luna-vision";
  assert.equal(moderationChatBody({ model: "gpt-4o-mini", messages: [] }).reasoning_effort, "low");
  assert.equal(moderationChatBody({ model: "gpt-6-luna", messages: [] }).reasoning_effort, "low");
  assert.equal(moderationTimeoutMs(), 12000);
  assert.equal(visionModelName(), "gpt-6-luna-vision");
  delete process.env.MODERATION_REASONING_EFFORT;
  delete process.env.MODERATION_TIMEOUT_MS;
  delete process.env.MODERATION_VISION_MODEL;

  process.env.MODERATION_API_KEY = "test-key";
  const seen = [];
  const original = global.fetch;
  global.fetch = async (url, init) => {
    seen.push({ url, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({
      choices: [{ message: { content: "{\"profanity\":false,\"profanityWorkaround\":false,\"churchFatherQuoteException\":false,\"fakeQuote\":false,\"threatOfViolence\":false,\"reason\":\"ok\"}" } }],
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    const result = await evaluateModeration({ text: "A calm sentence about grace." });
    assert.equal(result.allowed, true);
    assert.equal(seen[0].url, DEFAULT_MODERATION_URL);
    assert.equal(seen[0].body.model, "gpt-6-luna");
    assert.equal(seen[0].body.reasoning_effort, "none");
    assert.equal(seen[0].body.max_completion_tokens, 4096);
    assert.equal(seen[0].body.max_tokens, undefined);

    seen.length = 0;
    const { evaluateAvatar } = await import("../moderate.js");
    const photo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    global.fetch = async (url, init) => {
      seen.push({ url, body: JSON.parse(init.body) });
      return new Response(JSON.stringify({
        choices: [{ message: { content: "{\"acceptable\":true,\"category\":\"person\",\"reason\":\"A person.\"}" } }],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    const verdict = await evaluateAvatar(photo);
    assert.equal(verdict.status, "approved");
    const image = seen[0].body.messages.at(-1).content.find((part) => part.type === "image_url");
    assert.equal(image.image_url.url, photo);
    assert.equal(seen[0].body.model, "gpt-6-luna");
  } finally {
    global.fetch = original;
    delete process.env.MODERATION_API_KEY;
  }
});
