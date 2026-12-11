import { createHash, randomBytes } from "node:crypto";

export function newId() {
  return randomBytes(12).toString("base64url");
}

export function newToken() {
  return randomBytes(32).toString("base64url");
}

export function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

export function nowIso() {
  return new Date().toISOString();
}

const PALETTE = ["#0f6e6b", "#c2410c", "#6d28d9", "#3730a3", "#0369a1", "#047857", "#9a3412", "#44403c", "#334155", "#be123c", "#0e7490", "#4d7c0f"];

export function colorFor(seed) {
  let hash = 0;
  for (const char of String(seed)) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

export function initialsFor(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  const letters = ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase();
  return letters || "D";
}

export function bannerFor(seed) {
  const color = colorFor(seed);
  return `linear-gradient(120deg, #10211f 0%, ${color} 52%, #e7d3b0 100%)`;
}
