import { policy } from "./policy.js";

const CHURCH_FATHERS = [
  "augustine", "chrysostom", "aquinas", "tertullian", "origen", "jerome", "ambrose",
  "athanasius", "basil the great", "gregory of nyssa", "gregory of nazianzus", "gregory the great",
  "irenaeus", "cyprian", "clement of alexandria", "clement of rome", "john of damascus",
  "boethius", "bernard of clairvaux", "anselm", "justin martyr", "polycarp", "ignatius of antioch",
  "lactantius", "hilary of poitiers", "cyril of alexandria", "leo the great", "church father",
];

const THEOLOGIANS = [
  "luther", "calvin", "wesley", "barth", "bonhoeffer", "edwards", "spurgeon", "owen",
  "knox", "zwingli", "melanchthon", "arminius", "whitefield", "tyndale", "wycliffe",
  "chesterton", "kierkegaard", "schleiermacher", "julian of norwich", "teresa of avila",
  "francis of assisi", "benedict of nursia", "reformer",
];

const SACRED = [
  "genesis", "exodus", "leviticus", "numbers", "deuteronomy", "psalm", "proverb", "isaiah",
  "jeremiah", "ezekiel", "daniel", "matthew", "mark", "luke", "john", "acts", "romans",
  "corinthians", "galatians", "ephesians", "philippians", "colossians", "thessalonians",
  "timothy", "titus", "hebrews", "james", "peter", "jude", "revelation", "job", "ecclesiastes",
  "king james", "kjv", "scripture", "qur'an", "quran", "torah", "talmud", "mishnah", "midrash",
  "hadith", "bhagavad", "gita", "upanishad", "sutra", "dhammapada", "guru granth", "tao te ching",
  "daodejing", "analects",
];

const WORKS = /\b(homily|sermon|epistle|confessions|city of god|summa|enarration|commentary|tractate|dialogue)\b/i;
const VERSE = /\d+\s*[:.,]\s*\d+/;

export function citationQualifies(citation) {
  const text = String(citation || "").toLowerCase().trim();
  if (text.length < 4) return false;
  const father = CHURCH_FATHERS.some((name) => text.includes(name))
    || THEOLOGIANS.some((name) => text.includes(name));
  const sacred = SACRED.some((name) => text.includes(name));
  const referenced = VERSE.test(text) || WORKS.test(text) || /.+,.+/.test(text);
  if (policy.quoteScope === "church_fathers") return father && referenced;
  if (father && referenced) return true;
  if (sacred && (referenced || text.length >= 8)) return true;
  return false;
}
