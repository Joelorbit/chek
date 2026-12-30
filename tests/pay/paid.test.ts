import { getAllBanks } from "@/chek/banks";
import { describe, expect, it } from "vitest";
import { EBirrParser } from "@/chek/parsers/ebirr";
import { KaafiParser } from "@/chek/parsers/kaafi";
import { SYNTH_KAAFI_LINK, SYNTH_KAAFI_RECEIPT_NO, kaafiPage } from "../fixtures/kaafi/receipt";

import type { Receipt } from "@/chek/types";
import { checkPaid, parseOrder, receiptIdOf, toCents, type Order } from "@/chek/order/paid";
import { parseBankDate } from "@/chek/order/date";
import { compareAccount, matchReceiver, normalizeName } from "@/chek/order/receiver";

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
const want = (over: Partial<Order> = {}): Order => ({
  amount: 1250.5,
  to: [{ name: "Tigist Alemu", account: "1000000006171" }],
  after: Date.parse("2026-10-03T09:00:00+03:00"),
  ...over,
});
const judge = (r: Partial<Receipt> = {}, w: Partial<Order> = {}) => checkPaid(receipt(r), want(w), NOW);

describe("checkPaid", () => {
  it("says paid for a receipt that pays for the order", () => {
    expect(judge()).toEqual({ paid: true, problems: [], receiptId: "cbe:FT26SAMPLE01" });
  });

  it("marks beta banks", () => expect(judge({ bankCode: "zemen" }).beta).toBe(true));

  it.each<[string, Partial<Receipt>, string]>([
    ["not verified", { verified: false }, "not_verified"],
    ["only decoded from a QR", { decodedOnly: true }, "not_verified"],
    ["one cent short", { amount: 1250.49 }, "wrong_amount"],
    ["more than the price", { amount: 1250.51 }, "wrong_amount"],
    ["no amount", { amount: undefined }, "wrong_amount"],
    ["not a number", { amount: NaN }, "wrong_amount"],
    ["dollars", { currency: "USD" }, "wrong_currency"],
    ["no currency", { currency: undefined }, "wrong_currency"],
    ["another account", { receiverAccount: "1****6172" }, "wrong_receiver"],
    ["same last 4 digits, another person", { receiverName: "MULE ACCOUNT" }, "wrong_receiver"],
    ["masked account, no name", { receiverName: undefined }, "wrong_receiver"],
    ["no account printed", { receiverAccount: undefined }, "receiver_not_shown"],
    ["paid before the order", { date: "Oct 3, 2026, 8:58 AM" }, "too_old"],
    ["paid last month", { date: "Sep 3, 2026, 9:05 AM" }, "too_old"],
    ["dated tomorrow", { date: "Oct 4, 2026, 9:05 AM" }, "date_in_future"],
    ["no date", { date: undefined }, "date_unreadable"],
    ["odd date", { date: "sometime" }, "date_unreadable"],
    ["pending", { transactionStatus: "Pending" }, "status_not_final"],
    ["unknown status", { transactionStatus: "QUEUED-7" }, "status_not_final"],
    ["labels in the note", { reason: "Transferred Amount 1,250.50 ETB" }, "suspicious_note"],
    ["bank printed no reference", { bankReference: undefined }, "no_bank_reference"],
  ])("refuses: %s", (_n, over, problem) => {
    const d = judge(over);
    expect(d.paid).toBe(false);
    expect(d.problems).toContain(problem);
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
    expect(matchReceiver(receipt({ receiverName: "TIGIST" }), want().to)).toBe("none");
    expect(matchReceiver(receipt({ receiverName: "TIGIST ALEMU BEKELE" }), want().to)).toBe("none");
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
    expect(matchReceiver(r, want().to)).toBe("none");
    expect(matchReceiver({ ...r, bankAccountNumber: ACC }, want().to)).toBe("full-account");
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

describe("parseOrder", () => {
  const me = { name: "Tigist Alemu", account: "1000000006171" };
  const good = { amount: 1250.5, after: "2026-10-03T09:00:00+03:00", to: me };
  it("accepts one account or a list", () => {
    expect(parseOrder(good)).toMatchObject({ amount: 1250.5, to: [me] });
    expect(parseOrder({ ...good, to: [me, me] })).toMatchObject({ to: [me, me] });
  });
  it.each<[unknown]>([
    [null], ["x"], [[]], [{}],
    [{ ...good, amount: "1250.5" }], [{ ...good, amount: 0 }], [{ ...good, amount: -5 }], [{ ...good, amount: 10.005 }], [{ ...good, amount: Infinity }],
    [{ ...good, after: undefined }], [{ ...good, after: "2026-10-03" }], [{ ...good, after: "2026-10-03T09:00:00" }], [{ ...good, after: "2026-99-03T09:00:00Z" }],
    [{ ...good, to: undefined }], [{ ...good, to: [] }], [{ ...good, to: [null] }], [{ ...good, to: { ...me, account: "1****6171" } }],
    [{ ...good, to: { ...me, name: "" } }], [{ ...good, to: { account: me.account } }], [{ ...good, to: { ...me, account: 1000000006171 } }],
  ])("refuses %j", (raw) => expect(typeof parseOrder(raw)).toBe("string"));
});

it("toCents is exact for money with 2 decimals", () => {
  for (const [n, c] of [[0.1, 10], [1.1, 110], [19.99, 1999], [20475, 2047500], [1234567.89, 123456789]]) expect(toCents(n)).toBe(c);
  expect(toCents(0.001)).toBeNull();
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
