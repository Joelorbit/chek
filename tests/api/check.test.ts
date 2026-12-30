import { afterEach, describe, expect, it, vi } from "vitest";
import { check } from "@/chek";
import { POST } from "@/app/api/verify/route";

afterEach(() => vi.unstubAllGlobals());

const REF = "ABCD1234EFGH";
const LINK = `https://transactioninfo.ethiotelecom.et/receipt/${REF}`;
const RELAY = "https://relay.test/api/verify";
const genuine = {
  verified: true, bank: "Telebirr", bankCode: "telebirr", reference: REF, bankReference: REF, amount: 500, currency: "ETB",
  date: "30-12-2026 10:00:00", senderName: "Abebe Kebede", receiverName: "Sheesh Shop", receiverAccount: "2519****5678",
  transactionStatus: "Completed", sourceUrl: LINK,
};
const order = { amount: 500, after: "2026-12-30T09:00:00+03:00", to: { name: "Sheesh Shop", account: "251912345678" } };
const answer = (body: unknown, status = 200) => {
  const f = vi.fn(async (..._: unknown[]) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", f);
  return f;
};
const post = (body: string, headers: Record<string, string> = {}) =>
  POST(new Request("http://x/api/verify", { method: "POST", body, headers: { "x-real-ip": "9.9.9.9", ...headers } }));

describe("check: one call", () => {
  it("answers paid with an id to store once", async () => {
    answer(genuine);
    const r = await check({ receipt: LINK, order }, RELAY);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ verified: true, paid: true, problems: [], receiptId: `telebirr:${REF}` });
  });

  it("a real receipt for something else is not paid", async () => {
    answer(genuine);
    const r = await check({ receipt: LINK, order: { ...order, amount: 501 } }, RELAY);
    expect(r.body).toMatchObject({ verified: true, paid: false, problems: ["wrong_amount"] });
  });

  it("asks which bank when a reference fits none or several, before any request", async () => {
    const f = answer(genuine);
    const r = await check({ receipt: "0000" });
    expect(r).toMatchObject({ status: 400, body: { verified: false, field: "bank" } });
    expect(r.body.choices).toContain("dashen");
    expect(f).not.toHaveBeenCalled();
  });

  it("refuses a bad order before asking a bank", async () => {
    const f = answer(genuine);
    const r = await check({ receipt: LINK, order: { amount: -1 } }, RELAY);
    expect(r).toMatchObject({ status: 400, body: { verified: false, code: "input", field: "order" } });
    expect(f).not.toHaveBeenCalled();
  });

  it("says paid: false on every failure when an order was sent", async () => {
    answer("nope", 500);
    const r = await check({ receipt: LINK, order }, RELAY);
    expect(r).toMatchObject({ status: 502, body: { verified: false, paid: false, problems: ["not_verified"], code: "unreachable", bankPage: LINK } });
  });

  it("refuses a text too long to be a receipt, before searching it", async () => {
    const f = answer(genuine);
    expect(await check({ receipt: `${LINK} ${"A1 ".repeat(5000)}`, order }, RELAY)).toMatchObject({ status: 400, body: { verified: false, paid: false, field: "receipt" } });
    expect(f).not.toHaveBeenCalled();
  });

  it("does not accept wrong types", async () => {
    for (const receipt of [undefined, null, 5, {}, [], ""]) expect((await check({ receipt })).body.verified).toBe(false);
  });
});

describe("relay", () => {
  it("sends only the bank and the reference, marked so it cannot loop", async () => {
    const f = answer(genuine);
    await check({ receipt: LINK, order }, RELAY);
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(RELAY);
    expect(JSON.parse(String(init.body))).toEqual({ bank: "telebirr", receipt: REF });
    expect(init.headers).toMatchObject({ "x-chek-relay": "1" });
    expect(init.redirect).toBe("error");
  });

  it.each([
    ["another reference", { ...genuine, reference: "ZZZZ9999ZZZZ" }],
    ["another bank", { ...genuine, bankCode: "cbe" }],
    ["no amount", { ...genuine, amount: undefined }],
    ["an unfinished payment", { ...genuine, transactionStatus: "Pending" }],
    ["verified as text", { ...genuine, verified: "true" }],
    ["not an object", "[]"],
    ["not JSON", "<html>"],
    ["an oversized body", { ...genuine, reason: "x".repeat(70_000) }],
  ])("refuses %s", async (_, body) => {
    answer(body);
    expect((await check({ receipt: LINK, order }, RELAY)).body).toMatchObject({ verified: false, paid: false });
  });

  it("passes on the bank's own no, and treats the relay's trouble as no answer", async () => {
    answer({ verified: false, code: "notFound", error: "No such receipt." }, 422);
    expect((await check({ receipt: LINK }, RELAY)).body).toMatchObject({ code: "notFound", error: "No such receipt." });
    answer({ verified: false, code: "tooMany", error: "Too many checks." }, 429);
    expect((await check({ receipt: LINK }, RELAY)).body).toMatchObject({ code: "unreachable" });
  });

  it("only takes an https address", async () => {
    const { relayUrl } = await import("@/chek/relay");
    expect(relayUrl("https://a.ts.net/")).toBe("https://a.ts.net/api/verify");
    for (const bad of ["http://a.ts.net", "ftp://a", "a.ts.net", "", "https://u:p@a.ts.net"]) expect(relayUrl(bad)).toBeNull();
  });
});

describe("POST /api/verify", () => {
  it("refuses bodies that are not a small JSON object", async () => {
    for (const body of ["", "[]", "null", "{", JSON.stringify({ image: "x".repeat(5_000_000) })]) {
      const res = await post(body, { "x-real-ip": "8.8.8.8" });
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ verified: false, paid: false });
    }
  });

  it("is never cached and never opens to other sites", async () => {
    const res = await post("{}");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("stops one address after 30 checks a minute", async () => {
    let last = 0;
    for (let i = 0; i < 31; i++) last = (await post("{}", { "x-real-ip": "7.7.7.7" })).status;
    expect(last).toBe(429);
    expect((await post("{}", { "x-real-ip": "7.7.7.8" })).status).toBe(400);
  });
});
