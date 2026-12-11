import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const base = process.env.BASE_URL || "http://127.0.0.1:5173";
const out = process.env.SHOT_DIR || "/tmp/discusr-shots";
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
const errors = [];

async function shot(page, name) {
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log("saved", name);
}

function watch(page) {
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
}

const phone = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
});
watch(phone);

await phone.goto(`${base}/`, { waitUntil: "networkidle" });
await phone.getByRole("tab", { name: "For you" }).waitFor();
await shot(phone, "phone_home");

await phone.getByRole("tab", { name: "Following" }).click();
await phone.waitForURL(/tab=following/);
await phone.getByText("Arjun Mehta").first().waitFor({ state: "hidden" });
await phone.getByRole("tab", { name: "For you" }).click();
await phone.waitForURL((url) => !url.searchParams.get("tab"));

await phone.getByRole("link", { name: "Open post by Elena Voss" }).first().click();
await phone.getByText("William Rowe").waitFor();
await shot(phone, "phone_post_detail");

await phone.goto(`${base}/compose`, { waitUntil: "networkidle" });
await phone.getByTestId("composer-input").click();
await phone.keyboard.type("This argument is bullshit.");
await phone.getByText("Profanity isn't allowed on Discusr and earns a strike.").waitFor();
const value = await phone.getByTestId("composer-input").inputValue();
if (/bullshit/i.test(value)) throw new Error(`composer did not mask profanity: ${value}`);
if (await phone.getByTestId("post-submit").isEnabled()) throw new Error("post should be disabled while profanity is present");
await shot(phone, "phone_compose_warning");

await phone.goto(`${base}/explore`, { waitUntil: "networkidle" });
await phone.getByRole("heading", { name: "Debate topics" }).waitFor();
await phone.getByRole("button", { name: "Christianity" }).click();
await phone.getByRole("heading", { name: "The problem of evil" }).waitFor();
const bodyText = await phone.locator("body").innerText();
for (const banned of ["Trending", "Sports", "News", "Entertainment", "GIF"]) {
  if (bodyText.includes(banned)) throw new Error(`Explore contains forbidden label: ${banned}`);
}
await shot(phone, "phone_explore");

await phone.goto(`${base}/profile/elenavoss`, { waitUntil: "networkidle" });
await phone.getByText("Strikes · 1 of 3").waitFor();
await pageReady(phone, "Only you can see this");
await shot(phone, "phone_profile");

await phone.goto(`${base}/profile/mayachen`, { waitUntil: "networkidle" });
await phone.getByRole("heading", { name: "Maya Chen" }).first().waitFor();
if (await phone.getByText("Only you can see this").count()) {
  throw new Error("strike count should be hidden on someone else's profile");
}

await phone.goto(`${base}/notifications`, { waitUntil: "networkidle" });
await phone.getByText("Strike 1 of 3 — profanity").waitFor();
await phone.goto(`${base}/rules#clean-language`, { waitUntil: "networkidle" });
await phone.getByRole("heading", { name: "2. Clean language and the strike system" }).waitFor();
await phone.getByText("Michael E. Perry").first().waitFor();

await phone.goto(`${base}/messages`, { waitUntil: "networkidle" });
await phone.getByText("David Levine").first().click();
await phone.getByText("Bring the case").waitFor();
await phone.goto(`${base}/bookmarks`, { waitUntil: "networkidle" });
await phone.getByText("Arjun Mehta").first().waitFor();
await phone.goto(`${base}/settings`, { waitUntil: "networkidle" });
await phone.getByRole("button", { name: "Dark" }).click();
await phone.locator("html.dark").waitFor();
await phone.getByRole("button", { name: "Light" }).click();

const desktop = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
});
watch(desktop);
await desktop.goto(`${base}/`, { waitUntil: "networkidle" });
await desktop.getByRole("heading", { name: "Debate topics" }).waitFor();
await desktop.getByRole("heading", { name: "Who to follow" }).waitFor();
const desktopText = await desktop.locator("body").innerText();
if (desktopText.includes("Trending")) throw new Error("desktop rail contains Trending");
await shot(desktop, "desktop_home");

await browser.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("all flows passed");

async function pageReady(page, text) {
  await page.getByText(text).first().waitFor();
}
