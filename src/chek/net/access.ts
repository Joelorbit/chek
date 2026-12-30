/**
 * Who may ask. Open to everyone by default, 30 checks a minute per address.
 *
 *   CHEK_KEY      secrets for your own projects (comma separated): 600 a minute each
 *   CHEK_PRIVATE  set to 1 to answer only requests that carry a key
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { clientIp, RateLimiter } from "./rate-limit";

/** Shorter secrets are ignored, so a weak one opens nothing. */
export const MIN_KEY_LENGTH = 32;

const visitors = new RateLimiter(30, 60_000);
const projects = new RateLimiter(600, 60_000);

const hash = (s: string) => createHash("sha256").update(s).digest();
const keys = () => (process.env.CHEK_KEY ?? "").split(",").map((k) => k.trim()).filter((k) => k.length >= MIN_KEY_LENGTH).map(hash);

export type Access = { ok: true } | { ok: false; status: 401 | 429; wait?: number; message: string };

export function access(headers: Headers): Access {
  const sent = /^Bearer (\S+)$/i.exec(headers.get("authorization") ?? "")?.[1];
  const given = sent ? hash(sent) : null;
  const known = given ? keys().find((k) => timingSafeEqual(k, given)) : undefined;

  // Wrong keys count as a visitor's checks, so guessing is slow.
  const wait = known ? projects.check(known.toString("hex")) : visitors.check(clientIp(headers));
  if (wait) return { ok: false, status: 429, wait, message: `Too many checks. Try again in ${wait} seconds.` };
  if (headers.has("authorization") && !known) return { ok: false, status: 401, message: "This key is not valid." };
  if (!known && process.env.CHEK_PRIVATE === "1") return { ok: false, status: 401, message: "This chek is private. Send its key." };
  return { ok: true };
}
