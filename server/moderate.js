import { hasProfanity, profanityRanges } from "../src/moderation.js";
import { policy } from "./policy.js";
import { citationQualifies } from "./quotes.js";

const THREATS = [
  /\bi\s*(?:am|'m|’m)\s+going\s+to\s+(?:kill|murder|shoot|stab)\b/i,
  /\bi\s*(?:am|'m|’m)\s+gonna\s+(?:kill|murder|shoot|stab)\b/i,
  /\bi\s+will\s+(?:kill|murder|shoot|stab)\s+(?:you|u|him|her|them)\b/i,
  /\bi(?:'ll|’ll)\s+(?:kill|murder|shoot|stab)\s+(?:you|u|him|her|them)\b/i,
  /\bi(?:'ll|’ll|\s+will)\s+end\s+you\b/i,
];

const MASK = /[A-Za-z]\u200b\*{3}/;

export function isThreat(text) {
  const value = String(text || "");
  return THREATS.some((pattern) => pattern.test(value));
}

function slices(text, ranges) {
  return ranges.map(([start, end]) => text.slice(start, end)).filter((part) => part.trim());
}

async function defaultLlm(payload) {
  const key = process.env.MODERATION_API_KEY;
  if (!key) return null;
  const url = process.env.MODERATION_API_URL || "https://api.openai.com/v1/chat/completions";
  const model = process.env.MODERATION_MODEL || "gpt-4o-mini";
  const response = await fetch(url, {
    method: "POST",
    signal: AbortSignal.timeout(Number(process.env.MODERATION_TIMEOUT_MS || 8000)),
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        {
          role: "system",
          content: [
            "You moderate language on a theology discussion site. You do not judge beliefs.",
            "Return only JSON with keys profanityWorkaround, churchFatherQuoteException, fakeQuote, threatOfViolence, reason.",
            "profanityWorkaround is true only when the writer sneaks in a curse word by misspelling, spacing, symbols, leetspeak, or a similar trick.",
            "churchFatherQuoteException is true only when a curse word sits inside a genuine, attributed quotation from a church father or a recognized sacred or classic source, and the quotation adds to the discussion.",
            "fakeQuote is true when the quotation looks invented, misattributed, or is an excuse to swear.",
            "threatOfViolence is true only when the writer threatens to kill, injure, or physically harm a person.",
            "Theological words such as hell, damnation, and damned are allowed. Disagreement is allowed.",
          ].join(" "),
        },
        { role: "user", content: JSON.stringify(payload) },
      ],
    }),
  });
  if (!response.ok) throw new Error(`Moderation model returned ${response.status}`);
  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content || "";
  const json = content.slice(content.indexOf("{"), content.lastIndexOf("}") + 1);
  return JSON.parse(json);
}

function threatDecision(text) {
  const mode = policy.violencePolicy;
  return {
    allowed: false,
    strike: mode === "strike" || mode === "suspend",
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
  const llmFn = options.llm === undefined ? (process.env.MODERATION_API_KEY ? defaultLlm : null) : options.llm;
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

  if (threat || llm?.threatOfViolence) return threatDecision(body || quote);

  const ownExcerpts = slices(body, bodyRanges);
  if (masked && !ownExcerpts.length) ownExcerpts.push(body.slice(0, 180));

  if (llm?.profanityWorkaround && !ownExcerpts.length && !quoteRanges.length) {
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
  if (quoteRanges.length && !ownExcerpts.length) {
    if (llm?.fakeQuote) quoteAllowed = false;
    else if (llm?.churchFatherQuoteException) quoteAllowed = true;
    else if (attributed && !llm?.fakeQuote) quoteAllowed = true;
  }

  if (ownExcerpts.length || (quoteRanges.length && !quoteAllowed)) {
    const excerpts = ownExcerpts.length ? ownExcerpts : slices(quote, quoteRanges);
    return {
      allowed: false,
      strike: true,
      suspendNow: false,
      excerpts: excerpts.length ? excerpts : [body.slice(0, 500)],
      reason: ownExcerpts.length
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
