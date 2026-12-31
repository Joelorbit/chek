/** The only way out to a bank: https, a host from the list, a time limit and a size limit. */
import { setTimeout as sleep } from "node:timers/promises";
import { hosts } from "../banks";
import { pinned } from "./pins";
import { readCapped } from "./read-body";

export interface Page {
  status: number;
  body: Buffer;
}

export interface Limits {
  headers?: Record<string, string>;
  maxBytes?: number;
  timeoutMs?: number;
  tries?: number;
  /** A status that is worth asking about once more, besides the 500s. */
  again?: number;
  /** How many connections may turn out not to speak https. They fail at once, before anything is asked. */
  slips?: number;
}

export const MB = 1024 * 1024;
const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";

/** Its message is meant for people. */
export class BadCertificate extends Error {}

async function once(from: string, { headers = {}, maxBytes = 2 * MB }: Limits, signal: AbortSignal): Promise<Page> {
  let url = new URL(from);
  for (let hop = 0; hop < 4; hop++) {
    if (url.protocol !== "https:" || url.username || url.password || !hosts.has(url.host)) throw new Error("Not the address of a bank");
    const res = await fetch(url, { headers: { "User-Agent": BROWSER, ...headers }, redirect: "manual", signal, ...pinned(url) });
    const location = res.status >= 300 && res.status < 400 && res.headers.get("location");
    if (!location) {
      const body = await readCapped(res.body, maxBytes);
      if (!body) throw new Error("Too large to be a receipt");
      return { status: res.status, body };
    }
    await res.body?.cancel();
    const next = new URL(location, url);
    if (next.origin !== url.origin) headers = {}; // what one bank is sent is not for another
    url = next;
  }
  throw new Error("Too many redirects");
}

const codeOf = (error: unknown) => String(((error as Error)?.cause as { code?: unknown })?.code ?? (error as { code?: unknown })?.code ?? "");

/** No new try after this long, or a person waits for a minute. */
const PATIENCE = 20_000;

export async function ask(url: string, limits: Limits): Promise<Page> {
  let { tries = 2, slips = 5 } = limits;
  const start = performance.now();
  const enough = () => --tries <= 0 || performance.now() - start > PATIENCE;
  for (;;) {
    try {
      const page = await once(url, limits, AbortSignal.timeout(limits.timeoutMs ?? 15_000));
      if ((page.status < 500 && page.status !== limits.again) || enough()) return page;
    } catch (error) {
      const code = codeOf(error);
      if (code === "CERT_HAS_EXPIRED") throw new BadCertificate("The bank's security certificate has run out, so nobody can be sure who is answering. Only the bank can renew it.");
      if (/CERT|CRL|ISSUER|LEAF|INVALID_(CA|PURPOSE)|HOSTNAME/.test(code)) throw new BadCertificate("The bank's security certificate is not a good one, so nobody can be sure who is answering.");
      // Awash now and then, and Siinqee mostly, speak plain HTTP on their https port.
      if (code === "ERR_SSL_WRONG_VERSION_NUMBER" && slips-- > 0) {
        await sleep(100);
        continue;
      }
      if (enough()) throw error;
    }
    await sleep(1000);
  }
}

const TRIES = 6;

/**
 * Telebirr and M-Pesa drop many connections without a word. So a new try starts every 2 seconds while
 * the earlier ones still wait, and the first answer counts.
 */
export async function askPatiently(url: string, limits: Limits): Promise<Page> {
  const done = new AbortController();
  try {
    return await Promise.race(Array.from({ length: TRIES }, async (_, i) => {
      await sleep(i * 2000, undefined, { signal: done.signal });
      try {
        return await once(url, limits, AbortSignal.any([done.signal, AbortSignal.timeout(8000)]));
      } catch (error) {
        const silent = (error as Error).name === "TimeoutError" || /TIMEOUT|TIMEDOUT/.test(codeOf(error));
        if (!silent || i === TRIES - 1) throw error;
        return new Promise<never>(() => {});
      }
    }));
  } finally {
    done.abort();
  }
}
