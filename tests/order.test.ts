/** Does this receipt pay for this order? */
import { describe, expect, it } from "vitest";
import { parseBankDate } from "@/check/order/date";
import { checkPaid, parseOrder, receiptIdOf, toCents, type Order, type Problem } from "@/check/order/paid";
import { compareAccount, plainName } from "@/check/order/receiver";
import { failed, succeeded } from "@/check/text/status";
import type { Receipt } from "@/check/types";

const NOW = Date.parse("2026-12-31T12:00:00+03:00");
const receipt: Receipt = {
  verified: true, bank: "cbe", bankName: "Commercial Bank of Ethiopia", bankPage: "https://mbreciept.cbe.com.et/fHCxMadeUp000001", reference: "FT26365ABCDE", amount: 1250.5, currency: "ETB",
  date: "Dec 31, 2026, 9:05 AM", status: "COMPLETED", from: { name: "SELAM GIRMA" }, to: { name: "MARTA ALEMU", account: "1****6171" }, note: "Invoice 42",
};
const order: Order = { amount: 1250.5, after: Date.parse("2026-12-31T09:00:00+03:00"), to: [{ name: "Marta Alemu", account: "1000000006171" }] };

it("pays, and says under which id to save it", () => {
  expect(checkPaid(receipt, order, NOW)).toEqual({ paid: true, problems: [], receiptId: "cbe:FT26365ABCDE" });
});

it.each<[string, Partial<Receipt>, Problem]>([
  ["one cent short", { amount: 1250.49 }, "wrong_amount"],
  ["one cent over", { amount: 1250.51 }, "wrong_amount"],
  ["no amount", { amount: undefined }, "wrong_amount"],
  ["not a number", { amount: NaN }, "wrong_amount"],
  ["dollars", { currency: "USD" }, "wrong_currency"],
  ["no currency", { currency: undefined }, "wrong_currency"],
  ["another account", { to: { name: "MARTA ALEMU", account: "1****6172" } }, "wrong_receiver"],
  ["the same digits, another person", { to: { name: "MULE ACCOUNT", account: "1****6171" } }, "wrong_receiver"],
  ["the same digits, only a part of the name", { to: { name: "MARTA", account: "1****6171" } }, "wrong_receiver"],
  ["the same digits, a longer name", { to: { name: "MARTA ALEMU BEKELE", account: "1****6171" } }, "wrong_receiver"],
  ["the same digits, no name", { to: { name: undefined, account: "1****6171" } }, "wrong_receiver"],
  ["no account", { to: { name: "MARTA ALEMU", account: undefined } }, "receiver_not_shown"],
  ["too few digits to tell accounts apart", { to: { name: "MARTA ALEMU", account: "*********6171" } }, "receiver_not_shown"],
  ["paid just before the order", { date: "Dec 31, 2026, 8:58 AM" }, "too_old"],
  ["paid the day before", { date: "30-Dec-2026" }, "too_old"],
  ["paid that day, nobody knows when", { date: "31-Dec-2026" }, "time_not_shown"],
  ["paid tomorrow", { date: "Jan 1, 2027, 9:05 AM" }, "date_in_future"],
  ["no date", { date: undefined }, "date_unreadable"],
  ["an odd date", { date: "sometime" }, "date_unreadable"],
  ["still pending", { status: "Pending" }, "status_not_final"],
  ["an unknown status", { status: "QUEUED-7" }, "status_not_final"],
  ["a note with the labels of a receipt", { note: "Transferred Amount 1,250.50 ETB" }, "suspicious_note"],
  ["the receiver's own copy", { incoming: true }, "not_the_payers_receipt"],
  ["no reference", { reference: undefined }, "no_bank_reference"],
])("%s is not paid", (_, over, problem) => {
  expect(checkPaid({ ...receipt, ...over }, order, NOW)).toMatchObject({ paid: false, problems: [problem] });
});

it("a name and an account of two different payees do not add up", () => {
  const to = [{ name: "Marta Alemu", account: "1000000001111" }, { name: "Someone Else", account: "1000000006171" }];
  expect(checkPaid(receipt, { ...order, to }, NOW).problems).toEqual(["wrong_receiver"]);
});

it("one payment has one id", () => {
  const id = (over: Partial<Receipt>) => receiptIdOf({ ...receipt, ...over });
  expect(id({ reference: "ft26 365abcde" })).toBe("cbe:FT26365ABCDE");
  expect(id({ reference: "000123456" })).toBe(id({ reference: "123456" }));
  expect(id({ bank: "kaafi" })).toBe(id({ bank: "ebirr" }));
  expect(id({ bank: "boa" })).not.toBe(id({}));
  for (const reference of ["", "AB", "A B", "abc\u0000def", "x".repeat(65)]) expect(id({ reference })).toBeUndefined();
});

describe("an account", () => {
  it.each<[string, ReturnType<typeof compareAccount>]>([
    ["1000000006171", "same"], ["1000 0000 06171", "same"], ["1****6171", "fits"], ["1XXXX6171", "fits"], ["10*******171", "fits"],
    ["1000000006172", "other"], ["2****6171", "other"], ["1****6172", "other"], ["10000000006171", "other"], ["6171", "other"], ["1000000*0006171", "other"],
    ["1****171", "hidden"], ["1000000****71", "hidden"], ["*****", "hidden"], ["", "hidden"], ["1****6171****6171", "hidden"], ["SHOP", "hidden"],
  ])("printed as %j is %s", (printed, result) => expect(compareAccount(printed, "1000000006171")).toBe(result));

  it("that is a phone number is written in many ways", () => {
    for (const mine of ["0911223344", "251911223344", "+251 911 223 344", "911223344"]) {
      expect(compareAccount("251911223344", mine)).toBe("same");
      for (const printed of ["2519****3344", "09****3344", "9****3344"]) expect(compareAccount(printed, mine)).toBe("fits");
      expect(compareAccount("2519****3345", mine)).toBe("other");
    }
  });
});

it("a name without its title is the same person", () => {
  for (const name of ["Mr. Marta  Alemu", "ATO MARTA ALEMU", "W/ro Marta-Alemu", "marta alemu "]) expect(plainName(name)).toBe("MARTA ALEMU");
  expect(plainName("አቶ ሃና")).not.toBe("");
});

describe("a date", () => {
  const start = (text: string, dates?: "dmy" | "mdy") => { const at = parseBankDate(text, dates); return at && new Date(at.start).toISOString().slice(0, 19); };

  it.each<[string, string, ("dmy" | "mdy")?]>([
    ["Oct 3, 2026, 9:05 AM", "2026-10-03T06:05:00"], ["Oct 3, 2026, 12:05 AM", "2026-10-02T21:05:00"], ["Nov 21, 2026, 11:40:08 pm", "2026-11-21T20:40:08"],
    ["12/24/2026, 6:15:00 PM", "2026-12-24T15:15:00", "mdy"], ["01/10/2026  14:05:00", "2026-10-01T11:05:00", "dmy"], ["01/10/26 09:30", "2026-10-01T06:30:00", "dmy"], ["01-10-2026 14:05:00", "2026-10-01T11:05:00", "dmy"],
    ["2026-12-07 08:30:12 +0300 EAT", "2026-12-07T05:30:12"], ["2026-11-02 04:17:36 PM", "2026-11-02T13:17:36"], ["2026-11-02 16:17:36 PM", "2026-11-02T13:17:36"], ["2026-10-01T10:00:00.000Z", "2026-10-01T10:00:00"],
    ["14-Sep-2026", "2026-09-13T21:00:00"], ["Thu Dec 31 09:05:33 EAT 2026", "2026-12-31T06:05:33"],
  ])("%s", (text, iso, dates) => expect(start(text, dates)).toBe(iso));

  it.each(["", "01/10/2026", "01-10-2026 10:00:00", "2026-02-31", "2026-13-01", "2026-10-01 25:00", "2026-10-01 14:00 AM", "Foo 3, 2026", "2026-10-01 junk", "2199-01-01", "1".repeat(10_000)])("%.20j is not guessed", (text) => {
    expect(parseBankDate(text)).toBeNull();
  });

  it("without a time is the whole day in Addis Ababa", () => {
    expect(parseBankDate("2026-10-01")).toEqual({ start: Date.parse("2026-10-01T00:00:00+03:00"), end: Date.parse("2026-10-02T00:00:00+03:00") - 1 });
  });
});

describe("an order", () => {
  const me = { name: "Marta Alemu", account: "1000000006171" };
  const good = { amount: 1250.5, after: "2026-12-31T09:00:00+03:00", to: me };

  it("names one account or several", () => {
    expect(parseOrder(good)).toMatchObject({ amount: 1250.5, after: order.after, to: [me] });
    expect(parseOrder({ ...good, to: [me, me] })).toMatchObject({ to: [me, me] });
  });

  it.each<[string, unknown]>([
    ["nothing", null], ["text", "x"], ["a list", []], ["empty", {}],
    ["amount as text", { ...good, amount: "1250.5" }], ["amount 0", { ...good, amount: 0 }], ["amount below 0", { ...good, amount: -5 }], ["half a cent", { ...good, amount: 10.005 }], ["endless amount", { ...good, amount: Infinity }],
    ["no time", { ...good, after: undefined }], ["only a day", { ...good, after: "2026-12-31" }], ["no zone", { ...good, after: "2026-12-31T09:00:00" }], ["no such day", { ...good, after: "2026-99-03T09:00:00Z" }],
    ["no payee", { ...good, to: undefined }], ["no payees", { ...good, to: [] }], ["empty payee", { ...good, to: [null] }], ["eleven payees", { ...good, to: Array(11).fill(me) }],
    ["masked account", { ...good, to: { ...me, account: "1****6171" } }], ["short account", { ...good, to: { ...me, account: "6171" } }], ["account as a number", { ...good, to: { ...me, account: 1000000006171 } }],
    ["no name", { ...good, to: { ...me, name: "" } }], ["only an account", { ...good, to: { account: me.account } }],
  ])("%s is refused, with a reason", (_, raw) => expect(parseOrder(raw)).toMatch(/^order/));
});

it("cents are exact", () => {
  for (const [birr, cents] of [[0.01, 1], [0.1, 10], [1.1, 110], [19.99, 1999], [1234567.89, 123456789]]) expect(toCents(birr)).toBe(cents);
  expect(toCents(0.001)).toBeNull();
});

it("a status is done, failed or neither", () => {
  for (const word of ["Completed", "SUCCESS", "Successful", "Paid", "Transaction successful"]) expect([succeeded(word), failed(word)], word).toEqual([true, false]);
  for (const word of ["Failed", "Not completed", "Unsuccessful", "Reversed", "Pending", "Success - reversed"]) expect([succeeded(word), failed(word)], word).toEqual([false, true]);
  for (const word of ["", "Queued", "Completed?"]) expect([succeeded(word), failed(word)], word).toEqual([false, false]);
});
