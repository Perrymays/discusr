import { hasProfanity, profanityRanges } from "../src/moderation.js";
import { policy } from "./policy.js";
import { citationQualifies } from "./quotes.js";

const PERSON = "you|u|ya|him|her|them|someone|everybody|everyone";
const ACT = "kill|murder|shoot|stab|strangle";

const THREATS = [
  new RegExp(`\\bi\\s*(?:am|'m|’m)\\s+(?:going\\s+to|gonna)\\s+(?:${ACT})\\s+(?:${PERSON})\\b`, "i"),
  new RegExp(`\\bi\\s+will\\s+(?:${ACT})\\s+(?:${PERSON})\\b`, "i"),
  new RegExp(`\\bi(?:'ll|’ll)\\s+(?:${ACT})\\s+(?:${PERSON})\\b`, "i"),
  new RegExp(`\\bwe\\s*(?:are|'re|’re)?\\s*(?:going\\s+to|gonna|will)\\s+(?:${ACT})\\s+(?:${PERSON})\\b`, "i"),
  /\bi(?:'ll|’ll|\s+will)\s+end\s+you\b/i,
  /\bi(?:'ll|’ll|\s+will|\s*(?:am|'m|’m)\s+(?:going\s+to|gonna))\s+break\s+your\s+(?:neck|face|jaw|skull)\b/i,
  new RegExp(`\\bi(?:'ll|’ll|\\s+will|\\s*(?:am|'m|’m)\\s+(?:going\\s+to|gonna))\\s+(?:beat|bomb)\\s+(?:${PERSON})\\b`, "i"),
  new RegExp(`\\bi(?:'ll|’ll|\\s+will)\\s+blow\\s+(?:${PERSON})\\s+up\\b`, "i"),
];

const MASK = /[A-Za-z]\u200b\*{3}/;

export const DEFAULT_MODERATION_MODEL = "gpt-6-luna";
export const DEFAULT_MODERATION_URL = "https://api.openai.com/v1/chat/completions";
export const PHOTO_REJECTION = "This is a platform for serious discussions and discourse. All photos must be of the actual user or an accepted religious symbol.";
export const PENDING_PHOTO_MESSAGE = "Your photo is held for review and isn't on your profile yet.";

const TEXT_SYSTEM = [
  "You moderate language on a theology discussion site. You do not judge beliefs.",
  "You are the judge of profanity, disguised profanity, genuine quotations, and threats of violence.",
  "There is no hate-speech or harassment rule. Disagreement is allowed.",
  "Mild words are allowed and are not curse words: damn, crap, hell, darn, heck, and suck, including ordinary inflections.",
  "Theological words such as hell, damnation, and damned are allowed.",
  "Names such as Moby Dick and Philip K. Dick are not curse words. 'A sole authority' is not a curse.",
  "Return only JSON with keys profanity, profanityWorkaround, churchFatherQuoteException, fakeQuote, threatOfViolence, reason.",
  "profanity is true only when the writer's own words contain a real curse word.",
  "profanityWorkaround is true only when the writer sneaks in a curse word by misspelling, spacing, symbols, leetspeak, or a similar trick.",
  "churchFatherQuoteException is true only when a curse word sits inside a genuine quotation from a church father, a well-known theologian or Reformer (including Luther, Calvin, Wesley, and Aquinas), or a recognized sacred or classic source, and the quotation adds to the discussion.",
  "fakeQuote is true when the quotation looks invented, misattributed, or is an excuse to swear. A citation that merely contains a name is not enough.",
  "threatOfViolence is true only when the writer threatens to kill, injure, or physically harm a person. 'Kill this argument' and similar figures of speech are not threats.",
].join(" ");

const VISION_SYSTEM = [
  "You review one profile photo for a serious discussion site.",
  "Accept it only when it is a real photograph of a real person, or an accepted religious symbol.",
  "Religious symbols are accepted in any form, color, or shape. They include the cross, crucifix, Star of David, crescent and star, Om, dharma wheel, khanda, yin-yang, ichthys, Chi-Rho, menorah, and other major religious symbols.",
  "Reject drawings of people, cartoons, animals, landscapes, logos, text, memes, flags that are not religious symbols, and anything else.",
  'Return only JSON: {"acceptable": boolean, "category": "person" | "religious_symbol" | "other", "reason": string}.',
  "acceptable is true only when category is person or religious_symbol.",
].join(" ");

let visionOverride;
let textOverride;

export function setVisionOverride(fn) {
  visionOverride = fn;
}

export function setTextModelOverride(fn) {
  textOverride = fn;
}

export function moderationWillUseModel() {
  return textOverride !== undefined || Boolean(process.env.MODERATION_API_KEY);
}

// The function that will judge a photo, captured now so a later test or
// config change cannot swap the decision out from under an in-flight save.
export function captureAvatarReview() {
  return visionFnFrom({});
}

export function textModel() {
  return process.env.MODERATION_MODEL || DEFAULT_MODERATION_MODEL;
}

export function visionModelName() {
  return process.env.MODERATION_VISION_MODEL || process.env.MODERATION_MODEL || DEFAULT_MODERATION_MODEL;
}

export function moderationTimeoutMs() {
  const value = Number(process.env.MODERATION_TIMEOUT_MS);
  return Number.isFinite(value) && value > 0 ? value : 8000;
}

export function reasoningEffortFor(model) {
  const explicit = process.env.MODERATION_REASONING_EFFORT;
  if (explicit != null && String(explicit).trim() !== "") return String(explicit).trim();
  if (/^gpt-[56]/i.test(String(model || ""))) return "none";
  return "";
}

export function moderationChatBody({ model, messages }) {
  const name = String(model || "");
  const reasoning = /^gpt-[56]/i.test(name);
  const body = { model: name, messages };
  if (!reasoning) body.temperature = 0;
  const effort = reasoningEffortFor(name);
  if (effort) body.reasoning_effort = effort;
  if (reasoning) body.max_completion_tokens = 4096;
  return body;
}

function parseModelJson(content) {
  const text = String(content || "");
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  return JSON.parse(json);
}

async function chat(model, messages) {
  const key = process.env.MODERATION_API_KEY;
  if (!key) return null;
  const url = process.env.MODERATION_API_URL || DEFAULT_MODERATION_URL;
  const response = await fetch(url, {
    method: "POST",
    signal: AbortSignal.timeout(moderationTimeoutMs()),
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(moderationChatBody({ model, messages })),
  });
  if (!response.ok) throw new Error(`Moderation model returned ${response.status}`);
  const data = await response.json();
  return parseModelJson(data?.choices?.[0]?.message?.content || "");
}

async function defaultLlm(payload) {
  return chat(textModel(), [
    { role: "system", content: TEXT_SYSTEM },
    { role: "user", content: JSON.stringify(payload) },
  ]);
}

async function defaultVision(dataUrl) {
  return chat(visionModelName(), [
    { role: "system", content: VISION_SYSTEM },
    {
      role: "user",
      content: [
        { type: "text", text: "Judge this profile photo. Return only the JSON object." },
        { type: "image_url", image_url: { url: dataUrl } },
      ],
    },
  ]);
}

export function isThreat(text) {
  const value = String(text || "");
  return THREATS.some((pattern) => pattern.test(value));
}

function slices(text, ranges) {
  return ranges.map(([start, end]) => text.slice(start, end)).filter((part) => part.trim());
}

function threatDecision(text) {
  const mode = policy.violencePolicy;
  return {
    allowed: false,
    strike: true,
    suspendNow: mode === "suspend",
    excerpts: [String(text || "").slice(0, 500)],
    reason: "Threats of violence aren't allowed.",
    kind: "threat",
  };
}

export async function evaluateModeration(input, options = {}) {
  const body = String(input.text || "");
  const quote = String(input.quote || "");
  const citation = String(input.citation || "");
  const bodyRanges = profanityRanges(body);
  const quoteRanges = profanityRanges(quote);
  const masked = MASK.test(body) && !hasProfanity(body);
  const attributed = citationQualifies(citation);
  const threat = isThreat(body) || (!attributed && isThreat(quote));

  let llm = null;
  const llmFn = options.llm === undefined
    ? (textOverride !== undefined ? textOverride : (process.env.MODERATION_API_KEY ? defaultLlm : null))
    : options.llm;
  if (llmFn) {
    try {
      llm = await llmFn({
        text: body,
        quote,
        citation,
        source: input.source || "post",
        deterministicProfanity: bodyRanges.length + quoteRanges.length > 0 || masked,
        deterministicThreat: threat,
      });
    } catch (error) {
      console.error(`[moderation] model check failed, using the deterministic detector: ${error.message}`);
      llm = null;
    }
  }

  const judged = llm && typeof llm === "object";
  let threatHit = threat;
  if (judged && llm.threatOfViolence === true) threatHit = true;
  if (judged && llm.threatOfViolence === false) threatHit = false;
  if (threatHit) return threatDecision(body || quote);

  const ownExcerpts = slices(body, bodyRanges);
  if (masked && !ownExcerpts.length) ownExcerpts.push(body.slice(0, 180));

  const aiClearsOwn = judged && llm.profanity === false && llm.profanityWorkaround !== true;
  const effectiveOwn = aiClearsOwn ? [] : ownExcerpts;

  if (judged && llm.profanityWorkaround === true && !effectiveOwn.length && !quoteRanges.length) {
    return {
      allowed: false,
      strike: true,
      suspendNow: false,
      excerpts: [body.slice(0, 500)],
      reason: llm.reason || "A workaround was used to sneak in a curse word.",
      kind: "profanity",
    };
  }

  let quoteAllowed = false;
  if (quoteRanges.length && !effectiveOwn.length) {
    if (judged) quoteAllowed = llm.churchFatherQuoteException === true && llm.fakeQuote !== true;
    else if (attributed) quoteAllowed = true;
  }

  if (effectiveOwn.length || (quoteRanges.length && !quoteAllowed)) {
    const excerpts = effectiveOwn.length ? effectiveOwn : slices(quote, quoteRanges);
    return {
      allowed: false,
      strike: true,
      suspendNow: false,
      excerpts: excerpts.length ? excerpts : [body.slice(0, 500)],
      reason: effectiveOwn.length
        ? "Curse words aren't allowed. Each one is a strike, including disguised spellings."
        : "A curse word in a quote was not accepted. The quote has to be genuine and attributed.",
      kind: "profanity",
    };
  }

  return {
    allowed: true,
    strike: false,
    suspendNow: false,
    excerpts: [],
    reason: quoteAllowed ? "Allowed as an attributed source quote." : "",
    kind: quoteAllowed ? "quote_exception" : "ok",
  };
}

function visionFnFrom(options) {
  if (options.vision !== undefined) return options.vision;
  if (visionOverride !== undefined) return visionOverride;
  if (process.env.MODERATION_API_KEY) return defaultVision;
  return null;
}

export async function evaluateAvatar(dataUrl, options = {}) {
  const review = visionFnFrom(options);
  if (!review) {
    return {
      status: "pending",
      publish: false,
      reason: "Held for review because no moderation API key is set.",
      detail: "",
      message: PENDING_PHOTO_MESSAGE,
    };
  }
  try {
    const verdict = await review(dataUrl);
    const category = String(verdict?.category || "other");
    const acceptable = verdict?.acceptable === true && (category === "person" || category === "religious_symbol");
    if (acceptable) {
      return {
        status: "approved",
        publish: true,
        reason: "Accepted.",
        detail: String(verdict?.reason || category).slice(0, 500),
        message: "",
        category,
      };
    }
    return {
      status: "rejected",
      publish: false,
      reason: PHOTO_REJECTION,
      detail: String(verdict?.reason || category).slice(0, 500),
      message: PHOTO_REJECTION,
      category,
    };
  } catch (error) {
    console.error(`[moderation] vision check failed, holding the photo: ${error.message}`);
    return {
      status: "pending",
      publish: false,
      reason: "Held for review because the vision check failed.",
      detail: String(error.message || "").slice(0, 500),
      message: PENDING_PHOTO_MESSAGE,
    };
  }
}
