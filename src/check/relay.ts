/** Telebirr and M-Pesa only answer networks in Ethiopia, so a copy abroad asks a second one that runs there. */
import type { Read } from "./banks/bank";
import { readCapped } from "./net/read-body";
import { json, obj, str } from "./text/value";
import type { Code } from "./types";

/** Keeps a relay from asking another relay. */
export const RELAY_HEADER = "x-check-relay";

export function relayUrl(): string | null {
  const url = URL.parse(process.env.CHECK_RELAY ?? "");
  return url?.protocol === "https:" && !url.username && !url.password ? `${url.origin}/api/verify` : null;
}

const FROM_THE_BANK: unknown[] = ["notFound", "notPaid", "mismatch", "unreadable", "unconfirmed"] satisfies Code[];

export async function askRelay(url: string, bank: string, receipt: string): Promise<Read> {
  const key = process.env.CHECK_RELAY_KEY;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", [RELAY_HEADER]: "1", ...(key && { Authorization: `Bearer ${key}` }) },
    body: JSON.stringify({ bank, receipt }),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });
  const said = obj(json((await readCapped(res.body, 64 * 1024)) ?? Buffer.alloc(0)));
  if (res.ok && said.verified === true && said.bank === bank) {
    const [from, to] = [obj(said.from), obj(said.to)];
    return { ...said, from: from.name, fromAccount: from.account, to: to.name, toAccount: to.account };
  }
  const error = str(said.error, 500);
  // Any other no, such as a wrong key, means that nobody asked the bank.
  return error && FROM_THE_BANK.includes(said.code) ? [said.code as Code, error] : "unreachable";
}
