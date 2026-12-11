function num(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function flag(name, fallback) {
  const value = process.env[name];
  if (value == null || value === "") return fallback;
  return value === "1" || value === "true";
}

export const policy = {
  get strikeLimit() {
    return num("STRIKE_LIMIT", 3);
  },
  get violencePolicy() {
    const value = process.env.VIOLENCE_POLICY || "block";
    return ["block", "strike", "suspend"].includes(value) ? value : "block";
  },
  get quoteScope() {
    return process.env.QUOTE_EXCEPTION_SCOPE === "church_fathers" ? "church_fathers" : "all_traditions";
  },
  get requireEmailVerification() {
    return flag("REQUIRE_EMAIL_VERIFICATION", false);
  },
  get reinstateResolvesStrikes() {
    return flag("REINSTATE_RESOLVES_STRIKES", true);
  },
  seal: {
    get accountDays() {
      return num("SEAL_ACCOUNT_DAYS", 90);
    },
    get cleanDays() {
      return num("SEAL_CLEAN_DAYS", 90);
    },
    get posts() {
      return num("SEAL_SUBSTANTIVE_POSTS", 50);
    },
    get traditions() {
      return num("SEAL_OTHER_TRADITIONS", 3);
    },
    get minWords() {
      return num("SEAL_MIN_WORDS", 40);
    },
  },
};

export const ACCOUNT_STATUSES = ["active", "suspended", "reinstated", "restricted", "deactivated"];

export function sealLimits() {
  return {
    accountDays: policy.seal.accountDays,
    cleanDays: policy.seal.cleanDays,
    posts: policy.seal.posts,
    traditions: policy.seal.traditions,
    minWords: policy.seal.minWords,
  };
}

export function permissionsFor(user) {
  const status = user?.status || "active";
  const base = {
    active: { canPost: true, canDm: true, canReact: true, canFollow: true },
    reinstated: { canPost: true, canDm: true, canReact: true, canFollow: true },
    suspended: { canPost: false, canDm: false, canReact: false, canFollow: false },
    restricted: {
      canPost: flag("RESTRICTED_CAN_POST", false),
      canDm: flag("RESTRICTED_CAN_DM", false),
      canReact: flag("RESTRICTED_CAN_REACT", true),
      canFollow: true,
    },
    deactivated: { canPost: false, canDm: false, canReact: false, canFollow: false },
  }[status] || { canPost: false, canDm: false, canReact: false, canFollow: false };

  if (policy.requireEmailVerification && user && !user.email_verified_at) {
    return { ...base, canPost: false, canDm: false, needsVerification: true };
  }
  return { ...base, needsVerification: false };
}

export function resolvesStrikes(status) {
  return policy.reinstateResolvesStrikes && (status === "reinstated" || status === "active");
}

export function traditionFromWorldview(worldview) {
  const value = String(worldview || "").toLowerCase();
  if (value.startsWith("christian")) return "christianity";
  if (value.startsWith("judais")) return "judaism";
  if (value.startsWith("islam") || value.startsWith("muslim")) return "islam";
  if (value.startsWith("hindu")) return "hinduism";
  if (value.startsWith("buddh")) return "buddhism";
  if (value.startsWith("sikh")) return "sikhism";
  if (value.startsWith("tao")) return "taoism";
  if (value.startsWith("athe")) return "atheism";
  if (value.startsWith("agnos")) return "agnosticism";
  if (value.startsWith("compar")) return "comparative";
  return worldview ? "other" : "";
}
