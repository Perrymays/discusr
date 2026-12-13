import path from "node:path";
import { config } from "./config.js";
import { one, q } from "./db.js";
import { newId, nowIso } from "./ids.js";

const MIME = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

const KEY = /^(avatar|banner|post)\/[A-Za-z0-9_-]+\.(png|jpe?g|webp)$/;

export function storageMode() {
  if (process.env.S3_BUCKET && process.env.S3_ACCESS_KEY && process.env.S3_SECRET_KEY) return "s3";
  return "database";
}

export function parseImageDataUrl(dataUrl) {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([a-z0-9+/=\s]+)$/i.exec(String(dataUrl || ""));
  if (!match) {
    const error = new Error("Use a PNG, JPEG, or WebP image.");
    error.status = 400;
    throw error;
  }
  const buf = Buffer.from(match[2].replace(/\s/g, ""), "base64");
  if (!buf.length || buf.length > 5_000_000) {
    const error = new Error("Images are limited to 5 MB.");
    error.status = 400;
    throw error;
  }
  return { mime: match[1].toLowerCase(), buf };
}

const MAX_EDGE = { avatar: 512, banner: 1600, post: 1600 };

async function shrink(buf, mime, kind) {
  const sharp = (await import("sharp")).default;
  const max = MAX_EDGE[kind] || 1600;
  const out = await sharp(buf, { failOn: "none" })
    .rotate()
    .resize({ width: max, height: max, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
  if (!out.length || out.length > 5_000_000) {
    const error = new Error("Images are limited to 5 MB.");
    error.status = 400;
    throw error;
  }
  return { mime: "image/jpeg", buf: out };
}

export async function storeImage({ dataUrl, kind }) {
  if (!["avatar", "banner", "post"].includes(kind)) {
    const error = new Error("Unknown image kind.");
    error.status = 400;
    throw error;
  }
  const parsed = parseImageDataUrl(dataUrl);
  const { mime, buf } = await shrink(parsed.buf, parsed.mime, kind);
  const key = `${kind}/${newId()}.${MIME[mime]}`;
  if (storageMode() === "s3") return putS3({ key, mime, buf });
  await q(
    "INSERT INTO images (key, content_type, data, created_at) VALUES (?, ?, ?, ?)",
    [key, mime, buf, nowIso()],
  );
  return { url: `/uploads/${key}`, key };
}

export async function readStoredImage(key) {
  const clean = String(key || "").replace(/^\/+/, "");
  if (!KEY.test(clean) || clean.includes("..")) return null;
  const row = await one("SELECT content_type, data FROM images WHERE key = ?", [clean]);
  if (!row) return null;
  const data = Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);
  return { contentType: row.content_type, data };
}

export function uploadsDir() {
  return path.join(config.dataDir, "uploads");
}

async function putS3({ key, mime, buf }) {
  const publicBase = process.env.S3_PUBLIC_URL;
  if (!publicBase) {
    const error = new Error("S3_PUBLIC_URL is required when object storage is configured.");
    error.status = 500;
    throw error;
  }
  const { S3Client, PutObjectCommand } = await import("@aws-sdk/client-s3");
  const client = new S3Client({
    region: process.env.S3_REGION || "us-east-1",
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "0",
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY,
      secretAccessKey: process.env.S3_SECRET_KEY,
    },
  });
  await client.send(new PutObjectCommand({
    Bucket: process.env.S3_BUCKET,
    Key: key,
    Body: buf,
    ContentType: mime,
  }));
  return { url: `${publicBase.replace(/\/$/, "")}/${key}`, key };
}
