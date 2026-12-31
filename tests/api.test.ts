/** POST /api/verify, from the outside: keys, limits, screenshots and the relay in Ethiopia. */
import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/banks/route";
import { POST } from "@/app/api/verify/route";
import { banks, getBank } from "@/check/banks";
import { samples } from "./samples";

const KEY = "k".repeat(40), OTHER = "o".repeat(40);
const LINK = "https://transactioninfo.ethiotelecom.et/receipt/DLV0SAMPLE";
const RELAY = "https://relay.test/relay.php";
const order = { amount: 1250.5, after: "2026-12-31T09:00:00+03:00", to: { name: "Marta Alemu", account: "0911000002" } };
const sample = samples.find(({ bank }) => bank === "telebirr")!;
const page = (note?: string, status?: string) => String(sample.answer(note, status));
const receipt = { verified: true, bank: "telebirr", reference: "DLV0SAMPLE", amount: 1250.5, currency: "ETB", to: { name: "MARTA ALEMU", account: "2519****0002" } };

beforeEach(() => {
  vi.stubEnv("CHECK_TRUST_PROXY", "1");
  vi.stubEnv("CHECK_RELAY", RELAY);
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-31T11:00:00+03:00") });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

let visitor = 0;
async function post(body: unknown, headers: Record<string, string> = {}) {
  const res = await POST(new Request("https://check.pro.et/api/verify", {
    method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "x-forwarded-for": `10.0.0.${++visitor}`, ...headers },
  }));
  return { status: res.status, headers: res.headers, body: await res.json() };
}

/** The relay hands on this page of the bank. */
function relaySays(answer: string | Buffer, status = 200, headers: Record<string, string> = { "x-check-status": String(status) }, own = 200) {
  const asked: { url: string; headers: Record<string, string>; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    asked.push({ url: String(url), headers: init.headers as Record<string, string>, init });
    return new Response(new Uint8Array(Buffer.from(answer)), { status: own, headers });
  });
  return asked;
}

describe("one question", () => {
  it("gets one answer", async () => {
    relaySays(page());
    const res = await post({ receipt: LINK, order });
    expect(res).toMatchObject({ status: 200, body: { ...receipt, paid: true, problems: [], receiptId: "telebirr:DLV0SAMPLE", bankName: "Telebirr", bankPage: LINK } });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("without an order says nothing about paid", async () => {
    relaySays(page());
    expect((await post({ receipt: LINK })).body).not.toHaveProperty("paid");
  });

  it("that cannot be answered is never paid", async () => {
    relaySays("nope", 500);
    expect(await post({ receipt: LINK, order })).toMatchObject({ status: 502, body: { verified: false, paid: false, problems: ["not_verified"], code: "unreachable", bankPage: LINK } });
    const asked = relaySays(page());
    expect(await post({ receipt: LINK, order: { amount: -1 } })).toMatchObject({ status: 400, body: { verified: false, paid: false, code: "input", field: "order" } });
    expect(await post({ receipt: "0000", order })).toMatchObject({ status: 400, body: { verified: false, paid: false, field: "bank", choices: ["zamzam", "hijra", "rammis"] } });
    expect(await post({ receipt: "DLV0SAMPLE", bank: "nobank" })).toMatchObject({ status: 404, body: { code: "unknownBank" } });
    expect(asked).toEqual([]);
  });

  it("must be a small JSON object", async () => {
    for (const body of ["", "[]", "null", "5", "{", { image: "x".repeat(5_000_000) }]) expect(await post(body)).toMatchObject({ status: 400, body: { verified: false, paid: false, code: "input" } });
    for (const odd of [undefined, null, 5, {}, [], "", ["x"], { toString: 1 }]) expect(await post({ receipt: odd, bank: odd, account: odd, phone: odd })).toMatchObject({ status: 400, body: { verified: false } });
  });

  it("that breaks Check shows nothing of its inside", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(getBank("telebirr")!, "link").mockImplementation(() => { throw new Error("secret detail"); });
    const res = await post({ receipt: LINK });
    expect(res).toMatchObject({ status: 500, body: { verified: false, paid: false, code: "internal" } });
    expect(JSON.stringify(res.body)).not.toContain("secret");
    expect(log).toHaveBeenCalledOnce();
    vi.restoreAllMocks();
  });
});

describe("who may ask", () => {
  const as = (key: string, headers = {}) => post({}, { authorization: `Bearer ${key}`, ...headers });

  it("everybody, 30 times a minute", async () => {
    const same = { "x-forwarded-for": "1.1.1.1" };
    for (let i = 0; i < 30; i++) expect((await post({}, same)).status).toBe(400);
    const res = await post({}, same);
    expect(res).toMatchObject({ status: 429, body: { code: "tooMany", wait: 2 } });
    expect(res.headers.get("retry-after")).toBe("2");
    expect((await post({}, { "x-forwarded-for": "9.9.9.9, 1.1.1.1" })).status).toBe(429);
    expect((await post({}, { "x-forwarded-for": "1.1.1.2" })).status).toBe(400);
  });

  it("a project with a key, much more often", async () => {
    vi.stubEnv("CHECK_KEY", `${OTHER}, ${KEY}`);
    for (let i = 0; i < 100; i++) expect((await as(KEY, { "x-forwarded-for": "2.2.2.2" })).status).toBe(400);
    expect((await as(OTHER)).status).toBe(400);
  });

  it("only projects, when it is private", async () => {
    vi.stubEnv("CHECK_KEY", KEY);
    vi.stubEnv("CHECK_PRIVATE", "1");
    expect(await post({ receipt: LINK })).toMatchObject({ status: 401, body: { verified: false, paid: false, code: "denied" } });
    expect((await as(KEY)).status).toBe(400);
    vi.stubEnv("CHECK_KEY", "");
    expect((await post({})).status).toBe(401); // private without a key is closed, not open
  });

  it("nobody with a wrong key, a short one, or one that was never set", async () => {
    expect((await as(KEY)).status).toBe(401);
    vi.stubEnv("CHECK_KEY", "short,,");
    for (const authorization of ["Bearer short", "Bearer ", "Bearer", `Basic ${KEY}`, `Bearer ${KEY}x`]) expect((await post({}, { authorization })).status).toBe(401);
  });

  it("nobody who keeps guessing", async () => {
    vi.stubEnv("CHECK_KEY", KEY);
    const same = { "x-forwarded-for": "3.3.3.3" };
    for (let i = 0; i < 30; i++) await as(`${"x".repeat(40)}${i}`, same);
    expect((await as("again", same)).status).toBe(429);
  });
});

describe("the relay", () => {
  beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); });
  afterEach(() => { vi.restoreAllMocks(); });

  it("is told only which page to fetch, with its key", async () => {
    vi.stubEnv("CHECK_RELAY_KEY", KEY);
    const asked = relaySays(page());
    await post({ receipt: LINK, order });
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ url: RELAY, headers: { "x-check-key": KEY, "x-check-ask": LINK }, init: { method: "POST", redirect: "error" } });
    expect(asked[0].init.body).toBeUndefined();
  });

  it.each<[string, string, string]>([
    ["another receipt", page().replaceAll("DLV0SAMPLE", "ZZZZ9999ZZ"), "mismatch"], ["a payment still pending", page("rent", "Pending"), "notPaid"], ["a web page", "<html><body>Welcome</body></html>", "unreadable"],
    ["no such receipt", "This request is not correct", "notFound"], ["far too much", "x".repeat(3_000_000), "unreachable"],
  ])("hands on %s, and it is judged like any page of a bank", async (_, answer, code) => {
    relaySays(answer);
    expect((await post({ receipt: LINK, order })).body).toMatchObject({ verified: false, paid: false, code });
  });

  it("that did not ask the bank is no answer from the bank", async () => {
    for (const [status, headers] of [[401, {}], [400, {}], [504, {}], [200, {}], [500, { "x-check-status": "200" }]] as const) {
      relaySays(page(), 200, headers, status);
      expect((await post({ receipt: LINK, order })).body, String(status)).toMatchObject({ verified: false, paid: false, code: "unreachable", bankPage: LINK });
    }
  });

  it("is used only over https, and without one Vercel says that it cannot ask", async () => {
    vi.stubEnv("VERCEL", "1");
    const asked = relaySays(page());
    for (const address of ["http://relay.test", "relay.test", "ftp://relay.test", "https://user:pass@relay.test", ""]) {
      vi.stubEnv("CHECK_RELAY", address);
      expect((await post({ receipt: LINK })).body, address).toMatchObject({ code: "unreachable", error: expect.stringContaining("inside Ethiopia"), bankPage: LINK });
    }
    expect(asked).toEqual([]);
  });

  it("is not needed for the other banks", async () => {
    const asked = relaySays("", 404);
    await post({ receipt: "https://mbreciept.cbe.com.et/fHCxMadeUp000001" });
    expect(asked[0].url).toBe("https://mbreciept.cbe.com.et/api/receipt/fHCxMadeUp000001");
  });
});

describe("a screenshot", () => {
  const photo = (name: string) => readFileSync(new URL(`photos/${name}`, import.meta.url)).toString("base64");
  const none = "This request is not correct";
  const sent = (asked: ReturnType<typeof relaySays>) => asked.map(({ headers }) => headers["x-check-ask"].split("/").at(-1));

  it.each([["qr.jpg", "qr", "ABCD1234EF"], ["text.jpg", "text", "DET9ABC2XY"], ["text.png", "text", "DET9ABC2XY"]])("%s is read by its %s", async (name, from, reference) => {
    const asked = relaySays(none);
    expect((await post({ image: photo(name) })).body).toMatchObject({ verified: false, code: "notFound", read: { receipt: expect.stringContaining(reference), from } });
    // Printed text may be misread, so the letters that look alike are asked for too.
    expect(sent(asked)).toEqual(from === "qr" ? [reference] : [reference, "DET9A8C2XY", "DET94BC2XY", "DFT9ABC2XY", "DET9ABCZXY"]);
  }, 30_000);

  it("that was misread by a letter is found all the same", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (_: string, { headers }: { headers: Record<string, string> }) => {
      asked.push(headers["x-check-ask"].split("/").at(-1)!);
      return new Response(asked.at(-1) === "DLV0SAMPLE" ? page() : none, { headers: { "x-check-status": "200" } });
    });
    expect((await post({ receipt: "DLVOSAMPLE", picture: true, order })).body).toMatchObject({ ...receipt, paid: true });
    expect(asked[0]).toBe("DLVOSAMPLE");
    expect(asked.length).toBeLessThanOrEqual(5); // Telebirr answers no more in a second
    expect((await post({ receipt: "DLV0SAMPLX", picture: true, order })).body).toMatchObject({ code: "notFound", paid: false, error: expect.stringContaining("we read DLV0SAMPLX") });
    asked.length = 0;
    expect((await post({ receipt: "DLVOSAMPLE", order })).body).toMatchObject({ code: "notFound", paid: false }); // a person wrote it like this
    expect(asked).toEqual(["DLVOSAMPLE"]);
  });

  it("with no receipt in it, or that is no picture, asks nobody", async () => {
    const asked = relaySays(page());
    for (const image of [photo("blank.jpg"), "AAAA", "%%%", Buffer.from("<svg>").toString("base64"), photo("qr.jpg").slice(0, 400)]) {
      expect(await post({ image, order })).toMatchObject({ status: 400, body: { verified: false, paid: false, field: "receipt" } });
    }
    expect(asked).toEqual([]);
  }, 30_000);

  it("of 20 million pixels is not unpacked, however small its file", async () => {
    const huge = PNG.sync.write(new PNG({ width: 5000, height: 4000 }), { colorType: 0, filterType: 0 }).toString("base64");
    expect(await post({ image: huge })).toMatchObject({ status: 400, body: { error: expect.stringContaining("too large") } });
  }, 30_000);

  it("is heavy, so visitors get six a minute and projects are not limited", async () => {
    vi.stubEnv("CHECK_KEY", KEY);
    const status = async (headers: object) => (await post({ image: "AAAA", receipt: " " }, { "x-forwarded-for": "4.4.4.4", ...headers })).status;
    for (let i = 0; i < 6; i++) expect(await status({})).toBe(400);
    expect(await status({})).toBe(429);
    expect(await status({ authorization: `Bearer ${KEY}` })).toBe(400);
  });
});

it("GET /api/banks lists every bank once", async () => {
  const list = await GET().json();
  expect(new Set(list.map((bank: { id: string }) => bank.id)).size).toBe(banks.length);
  expect(list[1]).toEqual({ id: "telebirr", name: "Telebirr", short: "Telebirr", beta: false, ethiopiaOnly: true, lacks: [], example: "DLV0SAMPLE" });
});
