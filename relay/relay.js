/**
 * Telebirr, M-Pesa and Bunna only answer computers in Ethiopia. From there this file asks them for Check, and hands their
 * page on as it is. It runs on Cloudflare, or anywhere else with `node relay.js`. relay.php does the same on web hosting.
 *
 * Whoever controls it can make a false receipt look real. So use only your own, and keep its key to yourself.
 */
const BANK = /^https:\/\/(?:transactioninfo\.ethiotelecom\.et|m-pesabusiness\.safaricom\.et|online\.bunnabanksc\.com)\/[\w./?=&%-]*$/;
const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";

/** Comparing what they become takes the same time for every wrong key. */
async function same(a, b) {
  const [x, y] = await Promise.all([a, b].map(async (key) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)))));
  return x.every((byte, i) => byte === y[i]);
}

export async function relay(headers, key = "") {
  const no = (status) => new Response(null, { status });
  if (key.length < 32 || !(await same(headers.get("x-check-key") ?? "", key))) return no(401);
  const url = headers.get("x-check-ask") ?? "";
  if (!BANK.test(url)) return no(400);

  // They drop many connections without a word.
  for (let tries = 0; tries < 4; tries++) {
    try {
      const page = await fetch(url, {
        headers: { "User-Agent": BROWSER, Accept: "application/json, text/html, */*", Referer: new URL("/", url).href },
        redirect: "manual",
        signal: AbortSignal.timeout(5000),
      });
      return new Response(await page.arrayBuffer(), { headers: { "x-check-status": String(page.status), "Content-Type": "application/octet-stream", "Cache-Control": "no-store" } });
    } catch {} // the next try may get through
  }
  return no(504);
}

const worker = { fetch: (request, env) => relay(request.headers, env.CHECK_KEY) };
export default worker;

if (globalThis.process?.argv[1]?.endsWith("relay.js")) {
  const { createServer } = await import("node:http");
  createServer(async (request, response) => {
    const answer = await relay(new Headers({ "x-check-key": request.headers["x-check-key"] ?? "", "x-check-ask": request.headers["x-check-ask"] ?? "" }), process.env.CHECK_KEY);
    response.writeHead(answer.status, Object.fromEntries(answer.headers)).end(Buffer.from(await answer.arrayBuffer()));
  }).listen(process.env.PORT ?? 3000);
}
