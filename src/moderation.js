const LEET = {
  "@": "a",
  "4": "a",
  "3": "e",
  "1": "i",
  "!": "i",
  "|": "i",
  "0": "o",
  $: "s",
  "5": "s",
  "7": "t",
};

// Letters that look like Latin letters in other scripts, after NFKC/NFKD.
const CONFUSABLES = {
  а: "a",
  ɑ: "a",
  α: "a",
  ӓ: "a",
  е: "e",
  ё: "e",
  ε: "e",
  ѕ: "s",
  с: "c",
  ϲ: "c",
  о: "o",
  ο: "o",
  ө: "o",
  р: "p",
  ρ: "p",
  х: "x",
  χ: "x",
  у: "y",
  γ: "y",
  і: "i",
  ι: "i",
  ї: "i",
  ӏ: "l",
  һ: "h",
  н: "h",
  κ: "k",
  к: "k",
  т: "t",
  τ: "t",
  υ: "u",
  µ: "u",
  ν: "v",
  ѵ: "v",
  ƒ: "f",
  φ: "f",
  ɡ: "g",
  ԁ: "d",
  ј: "j",
  ω: "w",
  ѡ: "w",
  ζ: "z",
  β: "b",
  ь: "b",
};

const ALLOWED = new Set([
  "damn", "damned", "damnit", "dammit", "crap", "craps", "crappy", "crapped", "crapping",
  "hell", "hells", "hellish", "darn", "darned", "darnit", "heck", "hecks",
  "suck", "sucks", "sucked", "sucking", "sucker", "suckers",
]);

const SUFFIX = "(?:ing|ers|er|ed|es|s)?";
const COMPACT_PATTERNS = [
  new RegExp(`^(?:mother)?f+u*c*k+${SUFFIX}$`),
  new RegExp(`^(?:bull)?s+h+i*t+(?:ting|ty|tier|ing|ers|er|ed|es|s)?$`),
  new RegExp(`^b+i+t+c+h+${SUFFIX}$`),
  /^a+s{2,}h+o+l+e+s?$/,
  /^b+a+s+t+a+r+d+s?$/,
  new RegExp(`^c+u+n+t+${SUFFIX}$`),
  /^d+i+c+k+s?$/,
  /^p+i+s+s+(?:ing|ers|er|ed|es)?$/,
  /^s+l+u+t+(?:ting|ty|s)?$/,
  /^wh+o+r+e+s?$/,
  /^wh+o+r+i+n+g$/,
  /^b+o+l+l+o+c+k+s?$/,
  /^w+t+f+s?$/,
  /^s+t+f+u+s?$/,
];

// "a-hole" is one token. Joining the words "a" and "hole" is ordinary English.
const SINGLE_PATTERNS = [/^aholes?$/];

const DICK_PHRASES = [/moby\s+dicks?/gi, /philip\s+k\.?\s+dicks?/gi];

export function toLetters(raw) {
  const folded = String(raw || "")
    .replace(/[\u200b-\u200d\ufeff\u2060]/g, "")
    .normalize("NFKC")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
  let out = "";
  for (const ch of folded) {
    const mapped = CONFUSABLES[ch] || LEET[ch] || ch;
    if (mapped >= "a" && mapped <= "z") out += mapped;
  }
  return out;
}

function disguises(compact) {
  const forms = new Set([compact]);
  const ph = compact.replace(/ph/g, "f");
  if (ph !== compact) forms.add(ph);
  const vu = compact.replace(/v/g, "u");
  if (vu !== compact) forms.add(vu);
  if (ph !== compact) forms.add(ph.replace(/v/g, "u"));
  return [...forms];
}

function isProfanity(compact, mode) {
  if (!compact || ALLOWED.has(compact)) return false;
  if (COMPACT_PATTERNS.some((pattern) => pattern.test(compact))) return true;
  if (mode !== "spaced" && SINGLE_PATTERNS.some((pattern) => pattern.test(compact))) return true;
  return false;
}

function anyForm(compact, mode) {
  return disguises(compact).some((form) => isProfanity(form, mode) && !ALLOWED.has(form));
}

function contractionHead(part) {
  const match = /^(.*?)['’](re|ve|ll|d|m|s|t)$/i.exec(part);
  return match ? match[1] : null;
}

function isProperDick(part) {
  const bare = String(part || "").replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, "");
  return /^Dicks?$/.test(bare);
}

function tokenCompact(part) {
  const head = contractionHead(part);
  return toLetters(head != null ? head : part);
}

function tokensOf(raw) {
  const tokens = [];
  const parts = String(raw || "").split(/(\s+)/);
  let index = 0;
  for (const part of parts) {
    const start = index;
    index += part.length;
    if (!part || /^\s+$/.test(part)) continue;
    const compact = tokenCompact(part);
    if (!compact) continue;
    tokens.push({ start, end: index, compact, raw: part, length: compact.length });
  }
  return tokens;
}

function phraseCovers(raw, start, end) {
  for (const pattern of DICK_PHRASES) {
    pattern.lastIndex = 0;
    let match = pattern.exec(raw);
    while (match) {
      const from = match.index;
      const to = from + match[0].length;
      if (start >= from && end <= to) return true;
      match = pattern.exec(raw);
    }
  }
  return false;
}

export function profanityRanges(raw) {
  const text = String(raw || "");
  const tokens = tokensOf(text);
  const ranges = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (!isProperDick(token.raw) && anyForm(token.compact, "token")) {
      ranges.push([token.start, token.end]);
    }
    if (token.length > 4) continue;
    let concat = token.compact;
    for (let j = i + 1; j < Math.min(tokens.length, i + 6); j += 1) {
      if (tokens[j].length > 4) break;
      concat += tokens[j].compact;
      if (concat.length > 18) break;
      if (anyForm(concat, "spaced")) ranges.push([token.start, tokens[j].end]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [];
  for (const range of ranges) {
    if (phraseCovers(text, range[0], range[1])) {
      const compact = toLetters(text.slice(range[0], range[1]));
      if (/^d+i+c+k+s?$/.test(compact)) continue;
    }
    const prev = merged[merged.length - 1];
    if (prev && range[0] <= prev[1]) prev[1] = Math.max(prev[1], range[1]);
    else merged.push([range[0], range[1]]);
  }
  return merged;
}

export function hasProfanity(raw) {
  return profanityRanges(raw).length > 0;
}

export function maskProfanity(raw) {
  const ranges = profanityRanges(raw);
  if (!ranges.length) return { text: String(raw ?? ""), flagged: false };
  let text = String(raw);
  for (let i = ranges.length - 1; i >= 0; i -= 1) {
    const [start, end] = ranges[i];
    const slice = text.slice(start, end);
    const first = (slice.match(/[a-z]/i) || ["*"])[0];
    text = `${text.slice(0, start)}${first}\u200b***${text.slice(end)}`;
  }
  return { text, flagged: true };
}

export function visibleText(text) {
  return String(text || "").replace(/\u200b/g, "");
}

export function countWords(text) {
  const clean = visibleText(text).trim();
  if (!clean) return 0;
  return clean.split(/\s+/).length;
}

export function countChars(text) {
  return visibleText(text).length;
}

export const FREE_WORD_LIMIT = 300;

// Paid plans on the pricing page are not assigned yet, so every author
// uses today's posting cap: this many characters, and FREE_WORD_LIMIT words.
export const POST_CHAR_LIMIT = 8000;

export function postLimits() {
  return { characters: POST_CHAR_LIMIT, words: FREE_WORD_LIMIT };
}
