/** The small file that asks the banks from inside Ethiopia. Whoever holds its key may ask for a bank's page, and for nothing else. */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { banks } from "@/check/banks";
import { relay } from "../relay/relay.js";

const realTimeout = setTimeout;
const KEY = "k".repeat(40);
const URL_ = "https://transactioninfo.ethiotelecom.et/receipt/DLV0SAMPLE";
const ask = (url = URL_, key = KEY, own: string | undefined = KEY): Promise<Response> => relay(new Headers({ "x-check-key": key, "x-check-ask": url }), own);

beforeEach(() => { vi.stubGlobal("setTimeout", (run: () => void, ms = 0) => realTimeout(run, ms / 100)); });
afterEach(() => { vi.unstubAllGlobals(); });

function bankSays(...answers: (Response | Error | Promise<never>)[]) {
  const asked: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    init.signal!.throwIfAborted(); // like the real one, which then asks nobody
    asked.push({ url, init });
    const answer = answers[Math.min(asked.length, answers.length) - 1];
    if (answer instanceof Error) throw answer;
    return answer;
  });
  return asked;
}

it("hands on what the bank said, also when that is an error", async () => {
  for (const status of [200, 404, 500]) {
    const asked = bankSays(new Response("ደረሰኝ", { status }));
    const said = await ask();
    expect(said).toMatchObject({ status: 200 });
    expect(said.headers.get("x-check-status")).toBe(String(status));
    expect(await said.text()).toBe("ደረሰኝ");
    expect(asked).toMatchObject([{ url: URL_, init: { redirect: "manual" } }]);
  }
});

it("tries again when the bank is silent, and then gives up", async () => {
  expect(bankSays(new Error("silent"), new Response("ok"))).toHaveLength(0);
  expect((await ask()).status).toBe(200);
  const asked = bankSays(new Error("silent"));
  const said = await ask();
  expect(said.status).toBe(504);
  expect(said.headers.get("x-check-status")).toBeNull();
  expect(asked).toHaveLength(9);
});

it("does not wait for a question that hangs, and asks no more once it has an answer", async () => {
  const hangs = new Promise<never>(() => {});
  const asked = bankSays(hangs, hangs, new Response("third"));
  expect(await (await ask()).text()).toBe("third");
  await new Promise((done) => realTimeout(done, 150));
  expect(asked).toHaveLength(3);
  expect(asked[0].init.signal!.aborted).toBe(true);
});

it("answers nobody without the key, and nobody at all when it has none or a short one", async () => {
  const asked = bankSays(new Response("ok"));
  for (const key of ["", "wrong", `${KEY}x`, KEY.slice(1)]) expect((await ask(URL_, key)).status).toBe(401);
  expect((await ask(URL_, "short", "short")).status).toBe(401);
  expect((await ask(URL_, "", "")).status).toBe(401);
  expect((await relay(new Headers({ "x-check-ask": URL_ }), undefined)).status).toBe(401);
  expect(asked).toEqual([]);
});

const OTHERS = [
  "", "transactioninfo.ethiotelecom.et/receipt/A", "http://transactioninfo.ethiotelecom.et/receipt/A", "https://evil.et/", "https://transactioninfo.ethiotelecom.et.evil.et/receipt/A",
  "https://transactioninfo.ethiotelecom.et@evil.et/receipt/A", "https://a:b@transactioninfo.ethiotelecom.et/receipt/A", "https://transactioninfo.ethiotelecom.et:8080/receipt/A", "https://transactioninfo.ethiotelecom.et\\@evil.et/",
  "https://transactioninfo.ethiotelecom.et", "https://xtransactioninfo.ethiotelecom.et/", "https://transactioninfoxethiotelecom.et/", "file:///etc/passwd", "https://127.0.0.1/", "https://mbreciept.cbe.com.et/api/receipt/A",
];

it("asks only the banks that need it", async () => {
  const asked = bankSays(new Response("ok"));
  for (const url of OTHERS) expect((await ask(url)).status, url).toBe(400);
  expect(asked).toEqual([]);
});

describe("both versions", () => {
  const needed = banks.filter((bank) => bank.ethiopiaOnly).flatMap((bank) => bank.sources).map((source) => source.host).sort();
  it.each(["relay.js", "relay.php"])("%s knows exactly the banks that only answer inside Ethiopia", (name) => {
    const [pattern] = /\^https[^\n]+\*\$/.exec(readFileSync(new URL(`../relay/${name}`, import.meta.url), "utf8"))!;
    const allowed = new RegExp(pattern.replaceAll("\\/", "/"));
    expect(pattern.match(/[a-z-]+(?:\\\.[a-z]+)+/g)!.map((host) => host.replaceAll("\\", "")).sort()).toEqual(needed);
    for (const source of banks.filter((bank) => bank.ethiopiaOnly).flatMap((bank) => bank.sources)) expect(`https://${source.host}${source.path({ ref: "QUJDRA==" })}`).toMatch(allowed);
    for (const url of OTHERS) expect(url).not.toMatch(allowed);
  });
});
