import { describe, expect, it } from "vitest";
import { EBirrParser } from "@/lib/parsers/ebirr";
import { KaafiParser } from "@/lib/parsers/kaafi";
import { SYNTH_KAAFI_LINK, SYNTH_KAAFI_RECEIPT_NO, kaafiPage } from "../fixtures/kaafi/receipt";
import { getAllBanks } from "@/lib";
import type { Receipt } from "@/lib/core/types";
import { callerClaimStore, type ClaimStore } from "@/lib/pay/claims";
import { betaAllowed, confirmPayment, parseExpectation, receiptIdOf, toCents, type PaymentExpectation } from "@/lib/pay/confirm";
import { parseBankDate } from "@/lib/pay/date";
import { compareAccount, matchReceiver, normalizeName } from "@/lib/pay/receiver";

const NOW = Date.parse("2026-10-03T12:00:00+03:00");
const receipt = (over: Partial<Receipt> = {}): Receipt => ({
  verified: true,
  bank: "Commercial Bank of Ethiopia",
  bankCode: "cbe",
  reference: "FT26SAMPLE01",
  bankReference: "FT26SAMPLE01",
  sourceUrl: "https://mbreciept.cbe.com.et/fHCxExampleRcpt01",
  senderName: "ABEBE KEBEDE",
  receiverName: "TIGIST ALEMU",
  receiverAccount: "1****6171",
  amount: 1250.5,
  currency: "ETB",
  date: "Oct 3, 2026, 9:05 AM",
  transactionStatus: "COMPLETED",
  reason: "Invoice 42",
  ...over,
});
const want = (over: Partial<PaymentExpectation> = {}): PaymentExpectation => ({
  orderId: "1001",
  amount: 1250.5,
  receivers: [{ name: "Tigist Alemu", account: "1000000006171" }],
  paidAfter: Date.parse("2026-10-03T09:00:00+03:00"),
  ...over,
});
const judge = (r: Partial<Receipt> = {}, w: Partial<PaymentExpectation> = {}, claims: ClaimStore = callerClaimStore) =>
  confirmPayment(receipt(r), want(w), "shop/1001", claims, NOW);

describe("confirmPayment", () => {
  it("accepts a receipt that pays for the order", async () => {
    expect(await judge()).toMatchObject({ accepted: true, reasons: [], receiptId: "cbe:FT26SAMPLE01", receiverMatch: "masked-account-and-name" });
  });

  it.each<[string, Partial<Receipt>, string]>([
    ["not verified", { verified: false }, "not_verified"],
    ["only decoded from a QR", { decodedOnly: true }, "not_verified"],
    ["one cent short", { amount: 1250.49 }, "amount_mismatch"],
    ["more than the price", { amount: 1250.51 }, "amount_mismatch"],
    ["no amount", { amount: undefined }, "amount_mismatch"],
    ["not a number", { amount: NaN }, "amount_mismatch"],
    ["dollars", { currency: "USD" }, "currency_mismatch"],
    ["no currency", { currency: undefined }, "currency_mismatch"],
    ["another account", { receiverAccount: "1****6172" }, "receiver_mismatch"],
    ["same last 4 digits, another person", { receiverName: "MULE ACCOUNT" }, "receiver_mismatch"],
    ["masked account, no name", { receiverName: undefined }, "receiver_mismatch"],
    ["no account printed", { receiverAccount: undefined }, "receiver_not_shown"],
    ["paid before the order", { date: "Oct 3, 2026, 8:58 AM" }, "paid_too_early"],
    ["paid last month", { date: "Sep 3, 2026, 9:05 AM" }, "paid_too_early"],
    ["dated tomorrow", { date: "Oct 4, 2026, 9:05 AM" }, "date_in_future"],
    ["no date", { date: undefined }, "date_unreadable"],
    ["odd date", { date: "sometime" }, "date_unreadable"],
    ["pending", { transactionStatus: "Pending" }, "status_not_final"],
    ["unknown status", { transactionStatus: "QUEUED-7" }, "status_not_final"],
    ["labels in the note", { reason: "Transferred Amount 1,250.50 ETB" }, "suspicious_note"],
    ["bank printed no reference", { bankReference: undefined }, "no_bank_reference"],
    ["beta bank", { bankCode: "zemen" }, "beta_bank"],
  ])("refuses: %s", async (_n, over, reason) => {
    const d = await judge(over);
    expect(d.accepted).toBe(false);
    expect(d.reasons).toContain(reason);
  });

  it("never claims a refused receipt", async () => {
    let claims = 0;
    const store: ClaimStore = { kind: "file", claim: async () => (claims++, "new") };
    await judge({ amount: 1 }, {}, store);
    expect(claims).toBe(0);
    await judge({}, {}, store);
    expect(claims).toBe(1);
  });

  it("refuses a used receipt, and repeats the answer for the same order", async () => {
    expect(await judge({}, {}, { kind: "file", claim: async () => "used" })).toMatchObject({ accepted: false, reasons: ["already_used"] });
    expect(await judge({}, {}, { kind: "file", claim: async () => "same-order" })).toMatchObject({ accepted: true, alreadyConfirmed: true });
  });

  it("a claim store failure is an error, never an acceptance", async () => {
    await expect(judge({}, {}, { kind: "redis", claim: async () => Promise.reject(new Error("down")) })).rejects.toThrow();
  });
});

describe("receiptIdOf: one id per transaction", () => {
  const id = (r: Partial<Receipt>) => receiptIdOf(receipt(r));
  it("ignores case, spaces and leading zeros", () => {
    expect(id({ bankReference: "ft26 sample01" })).toBe("cbe:FT26SAMPLE01");
    expect(id({ bankCode: "hijra", bankReference: "000123456" })).toBe(id({ bankCode: "hijra", bankReference: "123456" }));
  });
  it("is the same through every bank id that reaches the receipt", () => {
    expect(id({ bankCode: "cbe-new" })).toBe(id({ bankCode: "cbe" }));
    const sourceUrl = "https://receipt.ebirr.com/kaafimf/AAAAAAAAAAAAAAAAAAAAAA";
    expect(id({ bankCode: "kaafi", bankReference: "123456789012", sourceUrl })).toBe(id({ bankCode: "ebirr", bankReference: "123456789012", sourceUrl }));
  });
  it("covers every manifest entry that shares a parser host with another bank", () => {
    // A new alias must be added to receiptIdOf, or one receipt could be used twice.
    const byName = new Map<string, string[]>();
    for (const b of getAllBanks()) byName.set(b.name, [...(byName.get(b.name) ?? []), b.id]);
    expect([...byName.values()].filter((ids) => ids.length > 1).map((ids) => ids.sort())).toEqual([["cbe", "cbe-new"]]);
  });
});

describe("receiver", () => {
  const ACC = "1000000006171";
  it.each<[string | undefined, string]>([
    [ACC, "full"],
    ["1000 0000 06171", "full"],
    ["1****6171", "masked"],
    ["1XXXX6171", "masked"],
    ["1****171", "no"],
    ["2****6171", "no"],
    ["****", "no"],
    ["6171", "no"],
    [undefined, "no"],
    ["", "no"],
    ["1****6171****6171", "no"],
  ])("%j is %s", (shown, expected) => expect(compareAccount(shown, ACC)).toBe(expected));

  it("knows the forms of a phone number", () => {
    for (const want of ["0911223344", "251911223344", "+251 911 223 344", "911223344"]) {
      expect(compareAccount("251911223344", want)).toBe("full");
      expect(compareAccount("2519****3344", want)).toBe("masked");
      expect(compareAccount("09****3344", want)).toBe("masked");
    }
  });

  it("compares names whole, not by part", () => {
    expect(normalizeName("Mr. Tigist  Alemu")).toBe("TIGIST ALEMU");
    expect(matchReceiver(receipt({ receiverName: "TIGIST" }), want().receivers)).toBe("none");
    expect(matchReceiver(receipt({ receiverName: "TIGIST ALEMU BEKELE" }), want().receivers)).toBe("none");
  });

  it("a name and an account from two different expected receivers do not combine", () => {
    const receivers = [
      { name: "TIGIST ALEMU", account: "1000000001111" },
      { name: "SOMEONE ELSE", account: ACC },
    ];
    expect(matchReceiver(receipt(), receivers)).toBe("none");
  });

  it("Telebirr to a bank is judged by the real bank account", () => {
    const r = receipt({ bankCode: "telebirr", receiverName: "TIGIST ALEMU", receiverAccount: "1****6171", bankAccountNumber: "1000000002222", bankAccountName: "MULE" });
    expect(matchReceiver(r, want().receivers)).toBe("none");
    expect(matchReceiver({ ...r, bankAccountNumber: ACC }, want().receivers)).toBe("full-account");
  });
});

describe("parseBankDate", () => {
  const start = (s: string, bank = "cbe") => {
    const p = parseBankDate(s, bank);
    return p && new Date(p.start).toISOString();
  };
  it.each([
    ["Oct 3, 2026, 9:05 AM", "cbe", "2026-10-03T06:05:00.000Z"],
    ["Jul 9, 2026, 10:25:33 pm", "dashen", "2026-07-09T19:25:33.000Z"],
    ["5/20/2026, 7:29:00 PM", "cbe", "2026-05-20T16:29:00.000Z"],
    ["5/20/2026 7:29:00 PM", "cbe", "2026-05-20T16:29:00.000Z"],
    ["01/10/2026  14:05:00", "boa", "2026-10-01T11:05:00.000Z"],
    ["01/10/26 09:30", "boa", "2026-10-01T06:30:00.000Z"],
    ["01-10-2026 14:05:00", "telebirr", "2026-10-01T11:05:00.000Z"],
    ["2026-05-07 13:09:25 +0300 EAT", "kaafi", "2026-05-07T10:09:25.000Z"],
    ["2026-05-19 03:05:53 PM", "awash", "2026-05-19T12:05:53.000Z"],
    ["2026-10-01T10:00:00Z", "x", "2026-10-01T10:00:00.000Z"],
    ["14-Sep-2026", "zemen", "2026-09-13T21:00:00.000Z"],
    ["Tue Jun 17 17:59:39 EAT 2025", "rammis", "2025-06-17T14:59:39.000Z"],
    ["Oct 3, 2026, 12:05 AM", "cbe", "2026-10-02T21:05:00.000Z"],
  ])("%s (%s)", (s, bank, iso) => expect(start(s, bank)).toBe(iso));

  it.each([
    ["01/10/2026", "awash"],
    ["01-10-2026 10:00:00", "awash"],
    ["2026-02-31", "awash"],
    ["2026-13-01", "awash"],
    ["2026-10-01 25:00", "awash"],
    ["Foo 3, 2026", "cbe"],
    ["2026-10-01 junk", "awash"],
    ["", "cbe"],
    ["constructor", "constructor"],
  ])("refuses %j from %s rather than guess", (s, bank) => expect(parseBankDate(s, bank)).toBeNull());

  it("a date without a time covers the whole day in Addis Ababa", () => {
    const p = parseBankDate("2026-10-01", "wegagen")!;
    expect(p.precision).toBe("day");
    expect(p.end - p.start).toBe(86_400_000 - 1);
  });
});

describe("parseExpectation", () => {
  const good = { orderId: "1001", amount: 1250.5, paidAfter: "2026-10-03T09:00:00+03:00", receivers: [{ name: "Tigist Alemu", account: "1000000006171" }] };
  it("accepts a complete order", () => expect(parseExpectation(good).ok).toBe(true));
  it.each<[string, Record<string, unknown>]>([
    ["orderId", { orderId: "" }],
    ["orderId", { orderId: 1001 }],
    ["orderId", { orderId: "a b" }],
    ["amount", { amount: "1250.5" }],
    ["amount", { amount: 0 }],
    ["amount", { amount: -5 }],
    ["amount", { amount: 10.005 }],
    ["amount", { amount: Infinity }],
    ["paidAfter", { paidAfter: undefined }],
    ["paidAfter", { paidAfter: "2026-10-03" }],
    ["paidAfter", { paidAfter: "2026-10-03T09:00:00" }],
    ["paidAfter", { paidAfter: "2026-99-03T09:00:00Z" }],
    ["receivers", { receivers: [] }],
    ["receivers", { receivers: undefined }],
    ["receivers", { receivers: [null] }],
    ["receivers", { receivers: [{ name: "X Y", account: "1****6171" }] }],
    ["receivers", { receivers: [{ name: "", account: "1000000006171" }] }],
    ["receivers", { receivers: [{ account: "1000000006171" }] }],
  ])("refuses a bad %s: %j", (field, over) => expect(parseExpectation({ ...good, ...over })).toMatchObject({ ok: false, field }));
});

it("toCents is exact for money with 2 decimals", () => {
  for (const [n, c] of [[0.1, 10], [1.1, 110], [19.99, 1999], [20475, 2047500], [1234567.89, 123456789]]) expect(toCents(n)).toBe(c);
  expect(toCents(0.001)).toBeNull();
});

it("beta banks are off until named", () => {
  expect(betaAllowed("cbe", {})).toBe(true);
  expect(betaAllowed("zemen", {})).toBe(false);
  expect(betaAllowed("zemen", { CHEK_CONFIRM_BETA_BANKS: "cbebirr, zemen" })).toBe(true);
});

it("a KAAFI receipt read through either bank id gives the same receipt id", () => {
  const html = kaafiPage();
  const ids = [new KaafiParser(), new EBirrParser()].flatMap((p) => {
    const r = p.parse(html, "text/html");
    // A parser that refuses the page cannot be used to pay twice.
    return r.verified ? [receiptIdOf(receipt({ bankCode: p.bankId, bankReference: r.reference, sourceUrl: SYNTH_KAAFI_LINK }))] : [];
  });
  expect(ids).toContain(`ebirr-kaafimf:${SYNTH_KAAFI_RECEIPT_NO}`);
  expect(new Set(ids).size).toBe(1);
});
