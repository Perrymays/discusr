import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const base = "http://127.0.0.1:5173";
const out = "/tmp/discusr-seal";
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];

function watch(page) {
  page.on("pageerror", (error) => errors.push(error.message));
}

const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
watch(phone);

await phone.goto(`${base}/`, { waitUntil: "networkidle" });
await phone.getByRole("button", { name: "Discusr Seal, earned, never bought" }).first().waitFor();
const elenaRow = phone.locator("article").first();
if (await elenaRow.getByRole("button", { name: "Discusr Seal, earned, never bought" }).count()) {
  throw new Error("Elena should not have a Seal");
}
await phone.getByRole("button", { name: "Well argued" }).first().waitFor();
await phone.screenshot({ path: `${out}/phone_feed.png` });

await phone.getByRole("button", { name: "Discusr Seal, earned, never bought" }).first().click();
await phone.getByText("Discusr Seal — earned, never bought. Awarded for consistent, civil, well-argued debate.").waitFor();
await phone.getByRole("link", { name: "How the Seal is earned" }).click();
await phone.getByRole("heading", { name: "The Discusr Seal" }).waitFor();
await phone.getByText("It cannot be purchased, ever.").waitFor();
await phone.screenshot({ path: `${out}/phone_seal.png` });

await phone.goto(`${base}/profile/elenavoss`, { waitUntil: "networkidle" });
await phone.locator("#seal-progress").scrollIntoViewIfNeeded();
await phone.evaluate(() => {
  const el = document.getElementById("seal-progress");
  const top = el.getBoundingClientRect().top + window.scrollY - 64;
  window.scrollTo(0, top);
});
await phone.screenshot({ path: `${out}/phone_profile_progress.png` });
if (await phone.getByRole("button", { name: "Discusr Seal, earned, never bought" }).count()) {
  throw new Error("Elena's profile should not show an awarded Seal");
}

const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
watch(desktop);
await desktop.goto(`${base}/`, { waitUntil: "networkidle" });
await desktop.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "The Seal" }).waitFor();
await desktop.getByRole("heading", { name: "Who to follow" }).waitFor();
await desktop.screenshot({ path: `${out}/desktop_home.png` });

await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("seal shots ok");
