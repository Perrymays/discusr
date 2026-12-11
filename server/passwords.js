import { scrypt, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);

function params() {
  const N = Number(process.env.SCRYPT_N || 16384);
  return { N, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
}

export async function hashPassword(password) {
  const { N, r, p, maxmem } = params();
  const salt = randomBytes(16).toString("hex");
  const hash = await scryptAsync(password, salt, 32, { N, r, p, maxmem });
  return `scrypt$${N}$${salt}$${hash.toString("hex")}`;
}

export async function verifyPassword(password, stored) {
  const [scheme, nRaw, salt, hex] = String(stored || "").split("$");
  if (scheme !== "scrypt" || !nRaw || !salt || !hex) return false;
  const N = Number(nRaw);
  const { r, p, maxmem } = params();
  const hash = await scryptAsync(String(password), salt, 32, { N, r, p, maxmem });
  const expected = Buffer.from(hex, "hex");
  if (expected.length !== hash.length) return false;
  return timingSafeEqual(expected, hash);
}
