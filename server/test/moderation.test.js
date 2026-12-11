import assert from "node:assert/strict";
import test from "node:test";

delete process.env.MODERATION_API_KEY;
process.env.VIOLENCE_POLICY = "block";
process.env.QUOTE_EXCEPTION_SCOPE = "all_traditions";

const { evaluateModeration } = await import("../moderate.js");

test("curse words, leetspeak, spacing, and symbols are strikes", async () => {
  for (const text of ["this is shit", "f u c k", "sh1t", "f*ck", "b1tch", "a$$hole"]) {
    const result = await evaluateModeration({ text });
    assert.equal(result.allowed, false, text);
    assert.equal(result.strike, true, text);
    assert.ok(result.excerpts.length >= 1, text);
  }
});

test("each distinct curse word is its own strike", async () => {
  const result = await evaluateModeration({ text: "fuck this shit" });
  assert.equal(result.excerpts.length, 2);
});

test("theological words and ordinary words are allowed", async () => {
  for (const text of [
    "What do we mean by hell in the parable?",
    "Damnation is a theological claim, not an insult here.",
    "The damned in Dante's map are still persons.",
    "A bishop in Scunthorpe read the classic assumption with compassion.",
  ]) {
    const result = await evaluateModeration({ text });
    assert.equal(result.allowed, true, text);
    assert.equal(result.strike, false, text);
  }
});

test("an attributed church-father quote can contain strong language", async () => {
  const result = await evaluateModeration({
    text: "He is harsher than I would be. I want the argument, not the insult, so here is the line in context.",
    quote: "You are fit for shit and for nothing better.",
    citation: "John Chrysostom, Homily 17",
  });
  assert.equal(result.allowed, true);
  assert.equal(result.kind, "quote_exception");
});

test("a curse in the writer's own words is still a strike beside a valid quote", async () => {
  const result = await evaluateModeration({
    text: "This reading is shit.",
    quote: "You are fit for nothing better.",
    citation: "John Chrysostom, Homily 17",
  });
  assert.equal(result.strike, true);
  assert.equal(result.allowed, false);
});

test("an unattributed quote does not excuse a curse word", async () => {
  const result = await evaluateModeration({
    text: "Someone once said this.",
    quote: "This whole topic is shit.",
    citation: "my friend",
  });
  assert.equal(result.strike, true);
});

test("a model can allow a genuine quote or reject a fake one", async () => {
  const allowed = await evaluateModeration({
    text: "I am citing this because it changes the argument.",
    quote: "This is shit.",
    citation: "an obscure sermon",
  }, {
    llm: async () => ({
      churchFatherQuoteException: true,
      fakeQuote: false,
      profanityWorkaround: false,
      threatOfViolence: false,
      reason: "Attributed and on point.",
    }),
  });
  assert.equal(allowed.allowed, true);

  const rejected = await evaluateModeration({
    text: "Augustine basically said this.",
    quote: "This is shit.",
    citation: "Augustine, Confessions",
  }, {
    llm: async () => ({
      churchFatherQuoteException: false,
      fakeQuote: true,
      profanityWorkaround: false,
      threatOfViolence: false,
      reason: "The quotation looks invented.",
    }),
  });
  assert.equal(rejected.strike, true);
});

test("a model can catch a workaround the dictionary misses", async () => {
  const result = await evaluateModeration({ text: "what a phuck that is" }, {
    llm: async () => ({
      profanityWorkaround: true,
      churchFatherQuoteException: false,
      fakeQuote: false,
      threatOfViolence: false,
      reason: "Disguised curse word.",
    }),
  });
  assert.equal(result.strike, true);
  assert.match(result.reason, /workaround|Disguised/i);
});

test("threats of violence are blocked and are not ordinary profanity strikes by default", async () => {
  const result = await evaluateModeration({ text: "I will kill you if you post that again." });
  assert.equal(result.allowed, false);
  assert.equal(result.kind, "threat");
  assert.equal(result.strike, false);
});

test("scripture discussion is not treated as a threat", async () => {
  const result = await evaluateModeration({
    text: "The commandment says you shall not kill, and I want to know what the Hebrew verb is doing there.",
  });
  assert.equal(result.allowed, true);
});
