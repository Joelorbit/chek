/**
 * Telebirr, M-Pesa and Bunna only answer computers in Ethiopia. From there this file asks them for Check, and hands their
 * page on as it is: `node relay.js`. relay.php does the same on web hosting. Cloudflare will not do: Telebirr lets none of
 * its computers in, not even the ones in Addis Ababa.
 *
 * Whoever controls it can make a false receipt look real. So use only your own, and keep its key to yourself.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";

const BANK = /^https:\/\/(?:transactioninfo\.ethiotelecom\.et|m-pesabusiness\.safaricom\.et|online\.bunnabanksc\.com)\/[\w./?=&%-]*$/;
const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";
const hash = (text) => createHash("sha256").update(text).digest();

export async function relay(headers, key = "") {
  const no = (status) => new Response(null, { status });
  if (key.length < 32 || !timingSafeEqual(hash(headers.get("x-check-key") ?? ""), hash(key))) return no(401);
  const url = headers.get("x-check-ask") ?? "";
  if (!BANK.test(url)) return no(400);

  // Telebirr answers within a second or never. So a new try starts every 1.5 seconds, and the first answer counts.
  const done = new AbortController();
  const tries = Array.from({ length: 9 }, async (_, i) => {
    await new Promise((start) => setTimeout(start, i * 1500));
    const page = await fetch(url, {
      headers: { "User-Agent": BROWSER, Accept: "application/json, text/html, */*", Referer: new URL("/", url).href },
      redirect: "manual",
      signal: AbortSignal.any([done.signal, AbortSignal.timeout(8000)]),
    });
    return new Response(await page.arrayBuffer(), { headers: { "x-check-status": String(page.status), "Content-Type": "application/octet-stream", "Cache-Control": "no-store" } });
  });
  return Promise.any(tries).catch(() => no(504)).finally(() => done.abort());
}

if (process.argv[1]?.endsWith("relay.js")) {
  createServer(async (request, response) => {
    const answer = await relay(new Headers({ "x-check-key": request.headers["x-check-key"] ?? "", "x-check-ask": request.headers["x-check-ask"] ?? "" }), process.env.CHECK_KEY);
    response.writeHead(answer.status, Object.fromEntries(answer.headers)).end(Buffer.from(await answer.arrayBuffer()));
  }).listen(process.env.PORT ?? 3000);
}
