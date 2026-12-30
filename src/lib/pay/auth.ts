/**
 * API keys for the payment endpoints. No database: CHEK_API_KEYS lists
 * "name:sha256hex" pairs, so the environment never holds a usable key.
 * Create one with `npm run keygen -- <name>`.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const KEY_PREFIX = "chek_";
const KEY_RE = /^chek_[A-Za-z0-9_-]{43}$/;
const ENTRY_RE = /^([a-z0-9][a-z0-9-]{0,31}):([0-9a-f]{64})$/;

export interface ApiKeyEntry {
  /** Project name. Scopes order ids, so two projects can both have an order "1001". */
  name: string;
  hash: Buffer;
}

export class PayConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PayConfigError";
  }
}

export function hashKey(key: string): Buffer {
  return createHash("sha256").update(key, "utf8").digest();
}

export function generateKey(): string {
  return KEY_PREFIX + randomBytes(32).toString("base64url");
}

/** Throws on a malformed entry: a typo must not silently disable or weaken a key. */
export function parseApiKeys(raw: string | undefined): ApiKeyEntry[] {
  const entries = (raw ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return entries.map((e) => {
    const m = ENTRY_RE.exec(e);
    if (!m) throw new PayConfigError("CHEK_API_KEYS must be a comma-separated list of name:sha256hex.");
    return { name: m[1], hash: Buffer.from(m[2], "hex") };
  });
}

/** The project a request's Bearer key belongs to, or null. Compares every entry in constant time. */
export function authenticate(authorization: string | null, keys: readonly ApiKeyEntry[]): string | null {
  const m = /^Bearer ([^\s]{1,128})$/i.exec(authorization ?? "");
  if (!m || !KEY_RE.test(m[1])) return null;
  const given = hashKey(m[1]);
  let name: string | null = null;
  for (const k of keys) {
    if (timingSafeEqual(k.hash, given)) name = k.name;
  }
  return name;
}
