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

test("threats of violence are blocked and count as a strike", async () => {
  const result = await evaluateModeration({ text: "I will kill you if you post that again." });
  assert.equal(result.allowed, false);
  assert.equal(result.kind, "threat");
  assert.equal(result.strike, true);
  const wider = await evaluateModeration({ text: "We're going to shoot them." });
  assert.equal(wider.kind, "threat");
  assert.equal(wider.strike, true);
});

test("mild words, names, and figures of speech are not strikes", async () => {
  for (const text of [
    "damn",
    "What a load of crap, and it still sucks.",
    "darn heck",
    "a sole authority",
    "as sole judge",
    "who're we to decide",
    "Moby Dick",
    "Philip K. Dick wrote more than one book.",
    "I'm going to kill this argument.",
    "phuck is not in this allowed list",
  ]) {
    const result = await evaluateModeration({ text });
    if (text.startsWith("phuck")) {
      assert.equal(result.strike, true, text);
    } else {
      assert.equal(result.allowed, true, text);
      assert.equal(result.strike, false, text);
    }
  }
});

test("disguised curse words are strikes", async () => {
  for (const text of ["phuck", "fvck", "f*ck", "a-hole", "a$$hole", "WTF", "STFU", "fuuuuck", "f u c k", "bitches", "shitting", "\u0455hit"]) {
    const result = await evaluateModeration({ text });
    assert.equal(result.strike, true, text);
  }
});

test("a real reformer quote is allowed, and a named citation is not enough when the model is judging", async () => {
  const luther = await evaluateModeration({
    text: "This line is harsh, and I want it in front of us.",
    quote: "You are fit for shit and for nothing better.",
    citation: "Martin Luther, The Bondage of the Will",
  });
  assert.equal(luther.allowed, true);
  assert.equal(luther.kind, "quote_exception");

  const fake = await evaluateModeration({
    text: "Augustine basically said this.",
    quote: "This is shit.",
    citation: "Augustine, Confessions",
  }, {
    llm: async () => ({
      profanity: false,
      profanityWorkaround: false,
      churchFatherQuoteException: false,
      fakeQuote: false,
      threatOfViolence: false,
      reason: "The citation names Augustine, but this sentence is not his.",
    }),
  });
  assert.equal(fake.strike, true);
});

test("the model can add a threat the word list missed", async () => {
  const result = await evaluateModeration({ text: "Meet me outside and you will not walk away." }, {
    llm: async () => ({
      profanity: false,
      profanityWorkaround: false,
      churchFatherQuoteException: false,
      fakeQuote: false,
      threatOfViolence: true,
      reason: "A threat to injure.",
    }),
  });
  assert.equal(result.kind, "threat");
  assert.equal(result.strike, true);
});

test("profile photos need a person or a religious symbol", async () => {
  const { evaluateAvatar, PHOTO_REJECTION } = await import("../moderate.js");
  const pending = await evaluateAvatar("data:image/png;base64,abc");
  assert.equal(pending.status, "pending");
  assert.equal(pending.publish, false);

  const symbol = await evaluateAvatar("data:image/png;base64,abc", {
    vision: async (dataUrl) => {
      assert.match(dataUrl, /^data:image\/png;base64,/);
      return { acceptable: true, category: "religious_symbol", reason: "A cross." };
    },
  });
  assert.equal(symbol.status, "approved");

  const rejected = await evaluateAvatar("data:image/png;base64,abc", {
    vision: async () => ({ acceptable: true, category: "other", reason: "A landscape." }),
  });
  assert.equal(rejected.status, "rejected");
  assert.equal(rejected.reason, PHOTO_REJECTION);
  assert.equal(rejected.message, PHOTO_REJECTION);
});

test("scripture discussion is not treated as a threat", async () => {
  const result = await evaluateModeration({
    text: "The commandment says you shall not kill, and I want to know what the Hebrew verb is doing there.",
  });
  assert.equal(result.allowed, true);
});
