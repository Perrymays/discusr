import { toLetters } from "../src/moderation.js";

export const RESERVED_NAME_MESSAGE = "That name is reserved. Admin, Discusr, and similar official names can't be used.";

const EXACT = new Set([
  "admin", "administrator", "discusr", "moderator", "mod",
  "official", "staff", "support", "root", "ops", "sysadmin",
]);

const CORE = ["administrator", "admin", "discusr", "moderator", "official", "staff", "support", "root", "mod"];
const PREFIXES = new Set(["the", "real", "official", "im", "iam", "its", "mr", "ms", "our", "sys", "super", "head", "team"]);
const SUFFIXES = new Set(["account", "user", "team", "ops", "official", "support", "page", "hq", "admin", "mod", "moderator"]);

function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let previous = i - 1;
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const current = row[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + cost);
      previous = current;
    }
  }
  return row[b.length];
}

function discusrLookalike(compact) {
  if (compact === "discusr" || compact === "discussr" || compact === "discuser" || compact === "diskusr") return true;
  if (compact === "discourse" || compact === "discourses" || compact === "discours") return false;
  if (compact.length < 6 || compact.length > 9) return false;
  return editDistance(compact, "discusr") <= 1;
}

export function isReservedIdentity(value) {
  const compact = toLetters(value);
  if (!compact || compact.length < 2) return false;
  if (EXACT.has(compact) || discusrLookalike(compact)) return true;
  for (const word of CORE) {
    if (compact === word) return true;
    if (compact.startsWith(word)) {
      const rest = compact.slice(word.length);
      if (SUFFIXES.has(rest) || /^\d+$/.test(rest)) return true;
    }
    if (compact.endsWith(word) && compact.length > word.length) {
      const rest = compact.slice(0, -word.length);
      if (PREFIXES.has(rest) || /^\d+$/.test(rest)) return true;
    }
  }
  return false;
}

export function isPlatformAdmin(user) {
  return Number(user?.gold_seal) === 1;
}
