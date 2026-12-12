import { conversations, posts, users } from "../src/data.js";
import { hasProfanity, maskProfanity } from "../src/moderation.js";

const samples = [];
for (const post of posts) {
  samples.push(post.text);
  if (post.source) samples.push(post.source.text, post.source.citation);
}
for (const user of users) samples.push(user.bio, user.name, user.worldview, user.location);
for (const conversation of conversations) {
  for (const message of conversation.messages) samples.push(message.text);
}

let failed = 0;
for (const text of samples) {
  if (hasProfanity(text)) {
    console.error("FALSE POSITIVE:\n", text.slice(0, 180));
    failed += 1;
  }
}

const mustFlag = ["fuck", "shit", "bullshit", "f u c k", "sh1t", "f*ck", "b1tch", "a$$hole", "this is bullshit.", "phuck", "fvck", "a-hole", "WTF", "STFU", "fuuuuck", "bitches", "shitting"];
for (const text of mustFlag) {
  if (!hasProfanity(text)) {
    console.error("MISSED:", text);
    failed += 1;
  }
}

const mustAllow = ["classic", "assumption", "Scunthorpe", "shift", "dictionary", "compassion", "bishop", "hell", "damnation", "damned", "God", "whose", "whole", "scholarship", "damn", "crap", "darn", "heck", "suck", "a sole authority", "as sole judge", "who're", "Moby Dick", "Philip K. Dick"];
for (const word of mustAllow) {
  if (hasProfanity(`The word is ${word} in this sentence.`)) {
    console.error("FALSE WORD:", word);
    failed += 1;
  }
}

const masked = maskProfanity("This reading is bullshit.");
if (!masked.flagged || /bullshit/i.test(masked.text) || !masked.text.includes("***")) {
  console.error("MASK FAILED:", JSON.stringify(masked));
  failed += 1;
} else {
  console.log("masked demo:", masked.text);
}

if (failed) {
  console.error(`${failed} moderation check(s) failed`);
  process.exit(1);
}
console.log(`moderation checks passed (${samples.length} sample strings)`);
