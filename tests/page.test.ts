import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { banks, getBank } from "@/check/banks";
import { read } from "@/check/input/read";
import { CODES, refuse, type Code, type Receipt } from "@/check/types";
import { verdictOf, whenPaid } from "@/ui/ask";
import { examples } from "@/ui/examples";
import { cardOf, lookAt } from "@/ui/recognize";
import { samples } from "./samples";

const cards = JSON.parse(JSON.stringify(banks.map(cardOf))) as ReturnType<typeof cardOf>[]; // as the browser gets them
const see = (text: string, picked?: string) => {
  const { banks, ...rest } = lookAt(text, cards, picked);
  return { ...rest, banks: banks.map(({ id }) => id) };
};

/** The banks that the server would ask, or ask about. */
const server = (receipt: string, bank?: string) => {
  const { found, otherwise } = read({ receipt, bank });
  return otherwise?.choices ?? [...new Set([...found.map((one) => one.bank.id), otherwise?.bank ?? found[0]?.bank.id])];
};

describe("the big word", () => {
  const real: Receipt = { verified: true, bank: "telebirr", bankName: "Telebirr", bankPage: "", amount: 1250, currency: "ETB", from: {}, to: {} };

  it("is only good for what the bank confirmed", () => {
    expect(verdictOf(real)).toEqual({ word: "Real", tone: "good" });
    for (const code of Object.keys(CODES) as Code[]) expect(verdictOf(refuse(code, "")).tone, code).not.toBe("good");
  });

  it("does not call a silent bank a no", () => {
    expect(verdictOf(refuse("unreachable", ""))).toEqual({ word: "No answer", tone: "unsure" });
  });
});

describe("when it was paid", () => {
  const now = Date.parse("2026-12-31T00:30:00+03:00"); // still the 30th in UTC

  it.each([
    ["31-12-2026 00:05:11", "Today at 00:05", false],
    ["30-12-2026 23:58:00", "Yesterday at 23:58", true],
    ["28-12-2026 14:05:11", "3 days ago, 28 Dec at 14:05", true],
    ["31-12-2025 14:05:11", "365 days ago, 31 Dec 2025 at 14:05", true],
    ["01-01-2027 09:00:00", "1 Jan at 09:00, in the future", true],
    ["2026-12-31", "Today", false],
    ["a while ago", "a while ago", true],
    [undefined, "The receipt shows no date", true],
  ])("%s is %s", (printed, text, old) => {
    expect(whenPaid(printed, "dmy", now)).toEqual({ text, old });
  });
});

describe("what was typed is recognized", () => {
  it.each(samples.map(({ bank, receipt }) => [receipt, bank]))("%s is from %s", (receipt, bank) => {
    expect(see(receipt).banks).toContain(bank);
    expect(see(receipt).banks).toEqual(server(receipt));
    if (receipt.startsWith("https:")) expect(see(`Dear customer, see ${receipt}. Thank you`)).toMatchObject({ enough: true });
  });

  it("exactly as the server does", () => {
    for (const text of ["ft26 365 abcde", "FT26365ABCDE&00006171", "1234567", "dlv0 samp le", "Ref: 108TEIN263650001. Zemen Bank", "Ref: SQB100a263650001", "Txn ID DLV41AB2C90", "12345678108ATCW2636500HM", "Your transaction number is DLVSHOESAB."]) {
      for (const picked of [undefined, "cbe", "zemen"]) expect(see(text, picked).banks, `${text} ${picked}`).toEqual(server(text, picked));
    }
  });

  it("and is sent when one of its banks can be asked with it", () => {
    expect(see("108TEIN263650001")).toEqual({ banks: ["dashen", "zemen", "siinqee"], enough: true });
    expect(see("1234567")).toEqual({ banks: ["zamzam", "hijra", "rammis"], enough: false });
  });

  it("asks for nothing that a link, an SMS or a whole code already has", () => {
    for (const text of ["https://cs.bankofabyssinia.com/slip/?trx=FT26365ABCDE12302", "FT26365ABCDE12302", "ft26365abcde 12302", "Paid. Ref FT26365ABCDE12302, thank you"]) expect(see(text), text).toEqual({ banks: ["boa"], enough: true });
  });

  it("asks for the digits only with a bare reference", () => {
    expect(see("FT26365ABCDE")).toMatchObject({ banks: ["cbe", "boa", "amhara"], enough: false });
    expect(see("FT26365ABCDE", "boa")).toMatchObject({ enough: false, need: { digits: 5, of: "payer" } });
    expect(see("FT26365ABCDE", "cbe")).toMatchObject({ enough: false, need: { digits: 8, of: "receiver" } });
    expect(see("DLV41AB2C90")).toMatchObject({ banks: ["cbebirr"], enough: false, need: { phone: true } });
  });

  it("is not guessed from another site", () => {
    for (const text of ["", "hello", "https://cs.bankofabyssinia.com.example.org/slip/?trx=1", "https://example.org/?u=cs.bankofabyssinia.com"]) expect(see(text), text).toMatchObject({ banks: [], enough: false });
  });
});

it("every bank has its logo", () => {
  for (const { id } of banks) {
    const logo = readFileSync(`public/banks/${id}.webp`);
    expect([logo.toString("latin1", 8, 12), logo.length < 12_000], id).toEqual(["WEBP", true]);
  }
});

it("the example shows a payment of today", () => {
  const { answer, at } = examples.real();
  expect(answer.verified && whenPaid(answer.date, getBank("telebirr")!.dates, at)).toMatchObject({ text: expect.stringMatching(/^(Today|Yesterday) at \d\d:\d\d$/) });
});
