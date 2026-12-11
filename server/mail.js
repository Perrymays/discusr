import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config.js";

export async function sendMail({ to, subject, text }) {
  const from = process.env.EMAIL_FROM || "Discusr <no-reply@discusr.local>";
  const record = { to, from, subject, text, createdAt: new Date().toISOString() };
  await fs.mkdir(config.dataDir, { recursive: true });
  await fs.appendFile(path.join(config.dataDir, "outbox.jsonl"), `${JSON.stringify(record)}\n`, "utf8");

  if (process.env.RESEND_API_KEY) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], subject, text }),
    });
    if (!response.ok) {
      const detail = await response.text();
      console.error(`[mail] Resend failed (${response.status}): ${detail.slice(0, 300)}`);
    }
    return;
  }

  if (process.env.EMAIL_WEBHOOK_URL) {
    const headers = { "Content-Type": "application/json" };
    if (process.env.EMAIL_WEBHOOK_AUTH) headers.Authorization = process.env.EMAIL_WEBHOOK_AUTH;
    const response = await fetch(process.env.EMAIL_WEBHOOK_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({ from, to, subject, text }),
    });
    if (!response.ok) console.error(`[mail] Webhook failed (${response.status})`);
    return;
  }

  console.log(`[mail] To ${to} — ${subject}. Saved to data/outbox.jsonl`);
}
