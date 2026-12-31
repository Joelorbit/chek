import { isIPv4, isIPv6 } from "node:net";

const MINUTE = 60_000;

/** Every call uses up its share of a minute, and nobody may be more than a minute ahead. */
export class RateLimiter {
  private readonly usedUntil = new Map<string, number>();

  constructor(
    readonly perMinute: number,
    readonly maxCallers = 5000,
  ) {}

  /** 0 when allowed, otherwise the seconds to wait. */
  check(caller: string, now = Date.now()): number {
    const used = Math.max(now, this.usedUntil.get(caller) ?? 0);
    const next = used + MINUTE / this.perMinute;
    const wait = Math.max(0, Math.ceil((next - now - MINUTE) / 1000));

    // Moved to the end, so the caller that has been quiet longest is the first to be forgotten.
    this.usedUntil.delete(caller);
    this.usedUntil.set(caller, wait ? used : next);
    if (this.usedUntil.size > this.maxCallers) this.usedUntil.delete(this.usedUntil.keys().next().value!);
    return wait;
  }
}

/**
 * Who is calling: the address that the proxy in front of Check saw, which is the last one in the list.
 * Without such a proxy the caller writes the whole list, so then everybody shares one limit.
 */
export function callerOf(headers: Headers): string {
  const behindProxy = process.env.VERCEL || process.env.CHECK_TRUST_PROXY === "1";
  const seen = behindProxy ? headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() : "";
  return home(seen ?? "") || "unknown";
}

/** One home or server usually has a whole /64 of IPv6 addresses, so that counts as one caller. */
function home(address: string): string | undefined {
  const [, ip] = /^\[(.+)\](?::\d+)?$/.exec(address) ?? /^([\d.]+):\d+$/.exec(address) ?? [address, address];
  const old = ip.replace(/^::ffff:(?=\d+\.)/i, "");
  if (isIPv4(old)) return old;
  if (!isIPv6(ip)) return undefined;
  const written = URL.parse(`http://[${ip}]`)?.hostname.slice(1, -1);
  const [head, tail] = (written ?? "").split("::").map((side) => side.split(":").filter(Boolean));
  const left = tail ? Array<string>(8 - head.length - tail.length).fill("0") : [];
  return [...head, ...left, ...(tail ?? [])].slice(0, 4).join(":");
}
