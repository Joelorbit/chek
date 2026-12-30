import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/verify/route";
import { Verifier } from "@/lib";
import { err, ok, type Receipt } from "@/lib/core/types";

const receipt: Receipt = {
  verified: true, bank: "Commercial Bank of Ethiopia", bankCode: "cbe", reference: "FT26SAMPLE01", bankReference: "FT26SAMPLE01",
  sourceUrl: "https://mbreciept.cbe.com.et/x", senderName: "ABEBE KEBEDE", receiverName: "TIGIST ALEMU", receiverAccount: "1****6171",
  amount: 1250.5, currency: "ETB", date: "2026-10-03 09:05", transactionStatus: "COMPLETED",
};
const input = { bank: "cbe", reference: "https://mbreciept.cbe.com.et/fHCxExampleRcpt01" };
const order = { amount: 1250.5, after: "2026-10-03T09:00:00+03:00", to: { name: "Tigist Alemu", account: "1000000006171" } };

let ip = 0;
const call = async (body: unknown) => {
  const r = await POST(new NextRequest("https://chek.shees.pro.et/api/verify", { method: "POST", headers: { "x-real-ip": `10.8.0.${ip++}` }, body: JSON.stringify(body) }));
  return { status: r.status, body: await r.json() };
};

beforeEach(() => void vi.useFakeTimers({ now: Date.parse("2026-10-03T12:00:00+03:00"), toFake: ["Date"] }));
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("POST /api/verify with an order", () => {
  it("answers paid, with no key", async () => {
    vi.spyOn(Verifier.prototype, "verify").mockResolvedValue(ok(receipt));
    expect(await call({ ...input, order })).toMatchObject({ status: 200, body: { paid: true, problems: [], receiptId: "cbe:FT26SAMPLE01" } });
    expect((await call({ ...input, order: { ...order, amount: 5000 } })).body).toMatchObject({ verified: true, paid: false, problems: ["wrong_amount"] });
  });

  it("asks the bank live even when the receipt is cached", async () => {
    const spy = vi.spyOn(Verifier.prototype, "verify").mockResolvedValue(ok(receipt));
    await call(input);
    const before = spy.mock.calls.length;
    await call({ ...input, order });
    expect(spy.mock.calls.length).toBe(before + 1);
  });

  it("a receipt the bank does not confirm is never paid", async () => {
    vi.spyOn(Verifier.prototype, "verify").mockResolvedValue(err({ kind: "EXTRACTION_ERROR", bank: "CBE", message: "no", code: "notFound" }));
    expect((await call({ ...input, order })).body).toMatchObject({ success: false, paid: false, problems: ["not_verified"] });
  });

  it("a bad order is a 400 before the bank is asked", async () => {
    const spy = vi.spyOn(Verifier.prototype, "verify");
    for (const bad of [null, {}, "x", { ...order, amount: "5" }]) {
      expect(await call({ ...input, order: bad })).toMatchObject({ status: 400, body: { success: false, paid: false, field: "order" } });
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it("without an order, nothing says paid", async () => {
    vi.spyOn(Verifier.prototype, "verify").mockResolvedValue(ok(receipt));
    expect((await call(input)).body).not.toHaveProperty("paid");
  });
});
