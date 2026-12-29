import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createHash, randomBytes } from "node:crypto";
import { trustedClientIp } from "./client-ip";
import { permits, type Capability, type ConsoleRole } from "./roles";
import { db } from "./db";
import { ensureConsoleAdmin } from "./seed";
import { hashPassword, needsRehash, verifyPassword } from "./password";
export { hashPassword };

export type User = { id: number; name: string; email: string; initials: string; role: ConsoleRole };
const COOKIE = "cp_session";

/** Only the stored value is hashed: the cookie keeps the raw token, so a copy of the database cannot sign in. */
const sessionHash = (token: string) => createHash("sha256").update(token).digest("hex");
// Checked when the email does not exist, so a missing user takes as long as a wrong password.
const DUMMY_HASH = hashPassword("dummy-password-for-timing");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Tries being checked right now, per account and address. Without this cap, one visitor could send many guesses together. */
const store = globalThis as typeof globalThis & { cardboardLogins?: Map<string, number> };
const inFlight = (store.cardboardLogins ??= new Map());
const MAX_PARALLEL = 5;
const MAX_PER_ADDRESS = 60;
const WINDOW_MS = 15 * 60_000;

/** Counts every try from one trusted address, so one visitor cannot test passwords on many accounts. */
function addressBlocked(address: string) {
  const key = `address|${address}`, now = new Date().toISOString();
  const row = db().prepare("SELECT failures,locked_until FROM login_attempts WHERE email=?").get(key) as { failures: number; locked_until: string | null } | undefined;
  const open = !!row?.locked_until && row.locked_until > now; // locked_until holds the end of the counting window here
  const tries = open ? row.failures + 1 : 1;
  db().prepare("INSERT INTO login_attempts(email,failures,locked_until,updated_at) VALUES(?,?,?,?) ON CONFLICT(email) DO UPDATE SET failures=excluded.failures,locked_until=excluded.locked_until,updated_at=excluded.updated_at")
    .run(key, tries, open ? row.locked_until : new Date(Date.now() + WINDOW_MS).toISOString(), now);
  return tries > MAX_PER_ADDRESS;
}

export async function login(email: string, password: string) {
  const normalized = email.trim().toLowerCase(), address = await trustedClientIp();
  // Without a trusted address all visitors share one key, so a cap or a lock would let a stranger keep the real user out.
  if (!address) return attempt(normalized, password, `${normalized}|unknown`, false);
  if (addressBlocked(address)) return null;
  const key = `${normalized}|${address}`, running = inFlight.get(key) ?? 0;
  if (running >= MAX_PARALLEL) return null;
  inFlight.set(key, running + 1);
  try {
    return await attempt(normalized, password, key, true);
  } finally {
    const left = (inFlight.get(key) ?? 1) - 1;
    if (left > 0) inFlight.set(key, left); else inFlight.delete(key);
  }
}

async function attempt(normalized: string, password: string, key: string, canLock: boolean) {
  ensureConsoleAdmin();
  const d = db();
  // The attempt counter is per email AND client address, so a stranger cannot lock the real user out from another address.
  // Without TRUSTED_PROXY_HOPS the address is unknown (headers can be forged), so the key is per email only.
  // The hard 15-minute lock is used only when the address is trusted. Without it the key is per email, and anyone
  // could lock the real admin out forever; the per-email slow-down below then does the job alone (review 2026-12-01).
  // Per-email slow-down (never a hard lock): after 5 tries in 15 minutes each answer waits 1s, 2s, 4s, up to 8s.
  const slowKey = `slow|${normalized}`;
  d.prepare("DELETE FROM login_attempts WHERE updated_at IS NULL OR updated_at < ?").run(new Date(Date.now() - 24 * 3600_000).toISOString());
  const limit = d.prepare("SELECT locked_until FROM login_attempts WHERE email=?").get(key) as { locked_until: string | null } | undefined;
  if (limit?.locked_until && limit.locked_until > new Date().toISOString()) return null;
  const slow = d.prepare("SELECT failures,updated_at FROM login_attempts WHERE email=?").get(slowKey) as { failures: number; updated_at: string | null } | undefined;
  const recent = slow?.updated_at && slow.updated_at > new Date(Date.now() - 15 * 60_000).toISOString() ? slow.failures : 0;
  // Count the try now (before waiting), so parallel tries see a growing number.
  d.prepare("INSERT INTO login_attempts(email,failures,locked_until,updated_at) VALUES(?,?,NULL,?) ON CONFLICT(email) DO UPDATE SET failures=excluded.failures,updated_at=excluded.updated_at").run(slowKey, recent + 1, new Date().toISOString());
  if (recent >= 5) await sleep(Math.min(2 ** (recent - 5), 8) * 1000);
  const token = randomBytes(24).toString("hex");
  const expires = new Date(Date.now() + 1000 * 60 * 60 * 12).toISOString();
  let u: (User & { password_hash: string }) | undefined;
  do {
    u = d.prepare("SELECT * FROM users WHERE lower(email) = ? AND active = 1").get(normalized) as typeof u;
    const passwordOk = await verifyPassword(password, u?.password_hash ?? DUMMY_HASH);
    if (!u || !passwordOk) {
      // Count inside the database, so wrong tries that finish together are all counted. A finished lock starts again at 1.
      const now = new Date().toISOString();
      const row = d.prepare(`INSERT INTO login_attempts(email,failures,locked_until,updated_at) VALUES(@key,1,NULL,@now)
        ON CONFLICT(email) DO UPDATE SET failures=CASE WHEN locked_until<=@now THEN 1 ELSE failures+1 END,
          locked_until=CASE WHEN locked_until>@now THEN locked_until END,updated_at=@now RETURNING failures,locked_until`)
        .get({ key, now }) as { failures: number; locked_until: string | null };
      if (canLock && row.failures >= 5 && !row.locked_until) d.prepare("UPDATE login_attempts SET locked_until=? WHERE email=?").run(new Date(Date.now() + WINDOW_MS).toISOString(), key);
      return null;
    }
    // The session is saved only if the account was not turned off or given a new password during the check. If it was, check again.
  } while (!d.prepare("INSERT INTO sessions(token, user_id, expires_at) SELECT ?, id, ? FROM users WHERE id = ? AND active = 1 AND password_hash = ?")
    .run(sessionHash(token), expires, u.id, u.password_hash).changes);
  d.prepare("DELETE FROM login_attempts WHERE email IN (?,?)").run(key, slowKey);
  d.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(new Date().toISOString());
  // Move an older, weaker hash to the current strength while the right password is at hand.
  if (needsRehash(u.password_hash)) d.prepare("UPDATE users SET password_hash = ? WHERE id = ? AND password_hash = ?").run(hashPassword(password), u.id, u.password_hash);
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", expires: new Date(expires), secure: process.env.NODE_ENV === "production" });
  return u.role;
}

export async function logout() {
  const c = await cookies();
  const t = c.get(COOKIE)?.value;
  if (t) db().prepare("DELETE FROM sessions WHERE token = ?").run(sessionHash(t));
  c.delete(COOKIE);
}

export async function currentUser(): Promise<User | null> {
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t) return null;
  const u = db().prepare(`SELECT u.id, u.name, u.email, u.initials, u.role FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND s.expires_at > ? AND u.active = 1`).get(sessionHash(t), new Date().toISOString()) as User | undefined;
  return u ?? null;
}

/** Use at the top of every console page / action. */
export async function requireUser(capability?: Capability) {
  const u = await currentUser();
  if (!u) redirect("/console/login");
  if (capability && !permits(u.role, capability)) redirect("/console?denied=1");
  return u;
}
