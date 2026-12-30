import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/verify/route";
import { check } from "@/chek";
import { referenceInText } from "@/chek/input/text";

afterEach(() => vi.unstubAllGlobals());

const photo = (name: string) => readFileSync(new URL(`../fixtures/photos/${name}`, import.meta.url)).toString("base64");
const RELAY = "https://relay.test/api/verify";
/** Stands in for the relay, and shows which reference was asked. */
const bank = () => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => {
    asked.push(JSON.parse(String(init.body)).receipt);
    return new Response(JSON.stringify({ verified: false, code: "notFound", error: "No." }), { status: 422 });
  }));
  return asked;
};

describe("a screenshot", () => {
  it("is read by its QR code first", async () => {
    const asked = bank();
    const r = await check({ image: photo("qr.jpg") }, RELAY);
    expect(asked).toEqual(["ABCD1234EF"]);
    expect(r.body).toMatchObject({ verified: false, code: "notFound", read: { from: "qr" } });
  });

  it.each(["text.jpg", "text.png"])("without a QR is read by its text: %s", async (name) => {
    const asked = bank();
    const r = await check({ image: photo(name) }, RELAY);
    expect(asked).toEqual(["DET9ABC2XY"]);
    expect(r.body.read).toEqual({ from: "text", receipt: "DET9ABC2XY" });
  }, 30_000);

  it("with nothing in it, broken, or not a picture is refused without asking a bank", async () => {
    const asked = bank();
    const hugePng = Buffer.concat([Buffer.from("89504e470d0a1a0a0000000d49484452000186a0000186a0", "hex"), Buffer.alloc(40)]).toString("base64");
    for (const image of [photo("blank.jpg"), hugePng, "AAAA", "%%%", Buffer.from("<svg>").toString("base64"), photo("qr.jpg").slice(0, 400)]) {
      const r = await check({ image, order: { amount: 1, after: "2026-12-30T09:00:00Z", to: { name: "Shop", account: "251912345678" } } }, RELAY);
      expect(r).toMatchObject({ status: 422, body: { verified: false, paid: false, field: "receipt" } });
    }
    expect(asked).toEqual([]);
  }, 30_000);

  it("is limited to six a minute for visitors", async () => {
    let last = 0;
    for (let i = 0; i < 7; i++) last = (await POST(new Request("http://x/api/verify", { method: "POST", body: JSON.stringify({ image: "AAAA" }), headers: { "x-real-ip": "6.6.6.6" } }))).status;
    expect(last).toBe(429);
  });
});

describe("a whole message", () => {
  it("gives up its receipt", async () => {
    const asked = bank();
    await check({ receipt: "Dear Abebe, you sent ETB 100.00.\nYour transaction number is DET9ABC2XY. See https://transactioninfo.ethiotelecom.et/receipt/DET9ABC2XY Thank you" }, RELAY);
    expect(asked).toEqual(["DET9ABC2XY"]);
  });

  it("never makes chek follow a link it does not know", async () => {
    const asked = bank();
    const r = await check({ receipt: "pay here https://evil.et/receipt/DET9ABC2XY now" }, RELAY);
    expect(r).toMatchObject({ status: 400, body: { verified: false, code: "input" } });
    expect(asked).toEqual([]);
  });

  it("without a receipt in it stays a no", () => {
    expect(referenceInText("hello there friend")).toBeNull();
    expect(referenceInText("You paid 100 birr. FT26345ABCDE")).toBe("FT26345ABCDE");
  });
});
