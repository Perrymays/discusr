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

const COMPACT_PATTERNS = [
  /^(?:mother)?f+u*c*k+(?:ing|er|ed)?$/,
  /^(?:bull)?s+h+i*t+(?:ty|tier)?$/,
  /^b+i+t+c+h+(?:es)?$/,
  /^a+s+h*o+l+e+$/,
  /^b+a+s+t+a+r+d+$/,
  /^c+u+n+t+$/,
  /^d+i+c+k+s?$/,
  /^p+i+s+s+$/,
  /^s+l+u+t+$/,
  /^wh+o+r+e+$/,
  /^b+o+l+l+o+c+k+s?$/,
];

function compactForm(token) {
  let out = "";
  for (const ch of token) {
    const low = ch.toLowerCase();
    if (LEET[low]) out += LEET[low];
    else if (low >= "a" && low <= "z") out += low;
  }
  return out;
}

function isProfanity(compact) {
  return COMPACT_PATTERNS.some((pattern) => pattern.test(compact));
}

function tokensOf(raw) {
  const tokens = [];
  const splitter = /(\s+)/;
  const parts = raw.split(splitter);
  let index = 0;
  for (const part of parts) {
    const start = index;
    index += part.length;
    if (!part || /^\s+$/.test(part)) continue;
    const compact = compactForm(part);
    if (!compact) continue;
    tokens.push({ start, end: index, compact, length: compact.length });
  }
  return tokens;
}

export function profanityRanges(raw) {
  const tokens = tokensOf(String(raw || ""));
  const ranges = [];
  for (let i = 0; i < tokens.length; i += 1) {
    if (isProfanity(tokens[i].compact)) ranges.push([tokens[i].start, tokens[i].end]);
    if (tokens[i].length > 4) continue;
    let concat = tokens[i].compact;
    for (let j = i + 1; j < Math.min(tokens.length, i + 5); j += 1) {
      if (tokens[j].length > 4) break;
      concat += tokens[j].compact;
      if (concat.length > 18) break;
      if (isProfanity(concat)) ranges.push([tokens[i].start, tokens[j].end]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [];
  for (const range of ranges) {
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
