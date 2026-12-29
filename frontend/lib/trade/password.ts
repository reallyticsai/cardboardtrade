import { randomBytes, scrypt, scryptSync, timingSafeEqual } from "node:crypto";

/*
 * New hashes: scrypt:N:r:p:salt:hash. Old hashes (salt:hash, N=16384 r=8 p=1) still work and are replaced after the
 * next successful sign-in. The backend uses the same format in backend/core/passwords.py: change both files together.
 */
const COST = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const LEGACY = { N: 2 ** 14, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const CURRENT = `scrypt:${COST.N}:${COST.r}:${COST.p}:`;
/** Longer input is refused before hashing, so nobody can make the server hash megabytes. */
export const MAX_PASSWORD = 512;

/** Runs in the background thread pool, so a sign-in does not freeze the website for other visitors. */
const derive = (password: string, salt: string, cost: typeof COST) =>
  new Promise<Buffer>((resolve, reject) => scrypt(password, salt, 32, cost, (error, key) => (error ? reject(error) : resolve(key))));

function same(key: Buffer, hex: string) {
  const expected = Buffer.from(hex, "hex");
  return expected.length === key.length && timingSafeEqual(expected, key);
}

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${CURRENT}${salt}:${scryptSync(password, salt, 32, COST).toString("hex")}`;
}

/** True only for the right password. A missing or old hash takes about as long as a new one. */
export async function verifyPassword(password: string, stored: string | null | undefined) {
  if (password.length > MAX_PASSWORD) return false;
  if (stored?.startsWith(CURRENT)) {
    const [salt, hash] = stored.slice(CURRENT.length).split(":");
    if (salt && hash) return same(await derive(password, salt, COST), hash);
  }
  const old = stored?.split(":") ?? [];
  if (old.length === 2 && old[0] && old[1] && same(await derive(password, old[0], LEGACY), old[1])) return true;
  await derive(password, "0".repeat(32), COST);
  return false;
}

export const needsRehash = (stored: string) => !stored.startsWith(CURRENT);
