import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const about = readFileSync(path.join(root, "src/pages/About.jsx"), "utf8");
const app = readFileSync(path.join(root, "src/App.jsx"), "utf8");
const chrome = readFileSync(path.join(root, "src/components/Chrome.jsx"), "utf8");
const auth = readFileSync(path.join(root, "src/pages/Auth.jsx"), "utf8");

const PARAGRAPHS = [
  "Discusr is a place where theology can be discussed without the noise of current events, sports, news, entertainment, and everything else that crowds the rest of the internet. We exist for the sole purpose of discussing and sharing one's faith.",
  "Every belief is welcome here, and so is honest doubt. Whether you're a lifelong believer, still searching, or questioning it all, you'll find people ready to talk about what matters most. Disagree as deeply as you like, as long as you do it with clean language and respect for the person on the other side.",
  "No distractions and no trends, just serious conversations about faith.",
];

test("about page states the purpose and is routed at /about", () => {
  assert.match(about, /useTitle\("About Discusr"\)/);
  assert.match(about, /title="About Discusr"/);
  assert.match(about, />About Discusr</);
  for (const paragraph of PARAGRAPHS) assert.ok(about.includes(paragraph));
  assert.match(about, /to="\/rules"/);
  assert.match(about, /Community Rules/);
  assert.match(about, /to="\/pricing"/);
  assert.match(about, />Pricing</);
  assert.match(app, /import About from "\.\/pages\/About"/);
  assert.match(app, /<Route path="about" element={<About \/>} \/>/);
  assert.match(app, /pathname === "\/about"/);
});

test("about sits next to rules and pricing in the desktop nav, mobile menu, and footer", () => {
  const side = chrome.slice(chrome.indexOf("const mainNav"), chrome.indexOf("function badgeCount"));
  const footer = chrome.slice(chrome.indexOf("<footer"), chrome.indexOf("</footer>"));
  const linksAt = chrome.indexOf("const links = [");
  const drawer = chrome.slice(linksAt, chrome.indexOf("return (", linksAt));
  for (const source of [side, drawer]) {
    const aboutAt = source.indexOf('{ to: "/about", label: "About"');
    const rulesAt = source.indexOf('{ to: "/rules", label: "Rules"');
    const pricingAt = source.indexOf('{ to: "/pricing", label: "Pricing"');
    assert.ok(aboutAt !== -1 && rulesAt !== -1 && pricingAt !== -1);
    assert.ok(aboutAt < rulesAt && rulesAt < pricingAt);
  }
  const aboutLink = footer.indexOf('to="/about"');
  const rulesLink = footer.indexOf('to="/rules"');
  const pricingLink = footer.indexOf('to="/pricing"');
  assert.ok(aboutLink !== -1 && aboutLink < rulesLink && rulesLink < pricingLink);
  assert.match(footer, />About</);
});

test("signup shows the short purpose and learn more without changing the age check", () => {
  const signup = auth.slice(auth.indexOf("export function Signup"), auth.indexOf("export function Forgot"));
  assert.match(signup, /A place where theology can be discussed without the noise of current events, sports, news and entertainment\. We exist for the sole purpose of discussing and sharing one's faith\./);
  assert.match(signup, /to="\/about"/);
  assert.match(signup, /Learn more/);
  assert.match(signup, /id="age-confirm"/);
  assert.match(signup, /I am at least 16 years old and agree to the Community/);
  assert.match(signup, /checked=\{form\.ageConfirmed\}/);
  assert.match(signup, /disabled=\{busy \|\| !form\.ageConfirmed\}/);
});
