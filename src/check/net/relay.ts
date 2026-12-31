/** Some banks only answer networks in Ethiopia. A copy abroad asks them through a small file that runs there: see relay/. */
import { MB, type Page } from "./fetch";
import { readCapped } from "./read-body";

export function relayUrl(): string | null {
  const url = URL.parse(process.env.CHECK_RELAY ?? "");
  return url?.protocol === "https:" && !url.username && !url.password ? url.href : null;
}

export async function askThrough(relay: string, bank: string, maxBytes = 2 * MB): Promise<Page> {
  const res = await fetch(relay, {
    method: "POST",
    headers: { "x-check-key": process.env.CHECK_RELAY_KEY ?? "", "x-check-ask": bank },
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });
  const status = Number(res.headers.get("x-check-status"));
  const body = await readCapped(res.body, maxBytes);
  if (res.ok && status && body) return { status, body };
  console.error(`The relay did not ask the bank. It said ${res.status}.`);
  throw new Error("No answer through the relay");
}
