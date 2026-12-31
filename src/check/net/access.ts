/**
 * Who may ask. Open to everyone by default, 30 checks a minute per address.
 *
 *   CHECK_KEY      keys for your own projects, comma separated: 600 a minute each
 *   CHECK_PRIVATE  1 = answer only requests that carry a key
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { refuse, type Refusal } from "../types";
import { callerOf, RateLimiter } from "./rate-limit";

/** Shorter keys are ignored, so a weak one opens nothing. */
const MIN_KEY = 32;

const visitors = new RateLimiter(30);
const projects = new RateLimiter(600);
const pictures = new RateLimiter(6);

const hash = (key: string) => createHash("sha256").update(key).digest();

function knownKey(headers: Headers): string | undefined {
  const sent = hash(/^Bearer (\S+)$/i.exec(headers.get("authorization") ?? "")?.[1] ?? "");
  const keys = (process.env.CHECK_KEY ?? "").split(",").map((key) => key.trim()).filter((key) => key.length >= MIN_KEY);
  return keys.map(hash).find((key) => timingSafeEqual(key, sent))?.toString("hex");
}

const tooMany = (what: string, wait: number) => refuse("tooMany", `Too many ${what} at once. Wait a few seconds, then try again.`, { wait });

export function turnAway(headers: Headers): Refusal | null {
  const key = knownKey(headers);
  // Wrong keys count as a visitor's checks, so guessing one is slow.
  const wait = key ? projects.check(key) : visitors.check(callerOf(headers));
  if (wait) return tooMany("checks", wait);
  if (key) return null;
  if (headers.has("authorization")) return refuse("denied", "This key is not valid.");
  return process.env.CHECK_PRIVATE === "1" ? refuse("denied", "This copy is private. Send its key.") : null;
}

/** Reading a picture is heavy work, so visitors get fewer of those. */
export function turnAwayPicture(headers: Headers): Refusal | null {
  const wait = knownKey(headers) ? 0 : pictures.check(callerOf(headers));
  return wait ? tooMany("pictures", wait) : null;
}
