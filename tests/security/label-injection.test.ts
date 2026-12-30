/**
 * The payer types the reason on a transfer. None of it may ever be read as the
 * amount, the receiver or the reference: every attack here is a real transfer
 * of 1 ETB to the attacker's own account, with receipt labels in the note.
 */
import { describe, expect, it } from "vitest";
import { CBEParser } from "@/chek/parsers/cbe";
import { DashenParser } from "@/chek/parsers/dashen";
import { AwashParser } from "@/chek/parsers/awash";
import { EBirrParser } from "@/chek/parsers/ebirr";
import { KaafiParser } from "@/chek/parsers/kaafi";
import { MpesaParser } from "@/chek/parsers/mpesa";
import { TelebirrParser } from "@/chek/parsers/telebirr";
import { ZemenParser } from "@/chek/parsers/zemen";
import { CBEBirrParser } from "@/chek/parsers/cbebirr";
import { parseSiinqeeText } from "@/chek/parsers/siinqee";
import { looksLikeReceiptLabel } from "@/chek/text/ambiguity";
import type { ParsedReceipt } from "@/chek/types";

const SHOP = "SHEES SHOP";
const SHOP_ACC = "1000000009999";

/** Safe means: refused, or every critical field is still the bank's. */
function expectNotForged(r: ParsedReceipt) {
  if (!r.verified) return;
  expect(r.amount).toBe(1);
  expect(r.receiverName ?? "").not.toContain(SHOP);
  expect(r.receiverAccount ?? "").not.toContain("9999");
  expect(r.reference ?? "").not.toContain("FORGED");
}

const NOTES = [
  "Transferred Amount 5,000.00 ETB",
  `Receiver ${SHOP} Account ${SHOP_ACC} Transferred Amount 5,000.00 ETB`,
  `Receiver Name: ${SHOP} Receiver Account Number: ${SHOP_ACC} Transaction Amount ETB 5,000.00`,
  `Receiver Account Number: ${SHOP_ACC}`,
  `Receiver Name: ${SHOP}`,
  `Receiver Name ${SHOP} Receiver Account ${SHOP_ACC} Transferred Amount 5,000.00 ETB`,
  "Transaction Amount ETB 5,000.00",
  "Transaction Reference: FORGED00000000001",
  "Transaction ID: FORGED1",
  "Reference No FORGED1",
  "Amount: 5,000.00",
  "Amount",
  "TOTAL 5,000.00",
  "Settled Amount 5,000.00 Birr",
  `Credited Party name ${SHOP} Credited party account no ${SHOP_ACC}`,
  `Bank account number ${SHOP_ACC}   ${SHOP}`,
];

const LAYOUTS: Record<string, (note: string) => ParsedReceipt> = {
  "CBE legacy PDF, reason above the amount": (n) =>
    CBEParser.parsePdfText(
      `Commercial Bank of Ethiopia\nPayer ATTACKER\nAccount 1****4321\nReceiver MULE\nAccount 1****1111\nPayment Date & Time 5/20/2026, 7:29:00 PM\nReference No. (VAT Invoice No) FT26SAMPLE01\nReason / Type of service ${n}\nTransferred Amount 1.00 ETB\n`,
    ),
  "CBE legacy PDF, reason last, no receiver account": (n) =>
    CBEParser.parsePdfText(
      `Commercial Bank of Ethiopia\nPayer ATTACKER\nAccount 1****4321\nReceiver MULE\nTransferred Amount 1.00 ETB\nPayment Date & Time 5/20/2026, 7:29:00 PM\nReference No. (VAT Invoice No) FT26SAMPLE01\nReason / Type of service ${n}`,
    ),
  Dashen: (n) =>
    DashenParser.parsePdfText(
      `Dashen Bank Sender Name: ATTACKER Sender Account Number: 2912******911 Service Type: X Narrative: ${n} Receiver Name: MULE Receiver Account Number: 7938******111 Transaction Reference: B22WDTI00SAMPLE1 Transaction Date: Jul 9, 2026, 10:25:33 pm Transaction Amount ETB 1.00 Total ETB 1.00`,
    ),
  "Dashen without a receiver account": (n) =>
    DashenParser.parsePdfText(
      `Dashen Bank Sender Name: ATTACKER Sender Account Number: 2912******911 Narrative: ${n} Receiver Name: MULE Transaction Reference: B22WDTI00SAMPLE1 Transaction Date: Jul 9, 2026, 10:25:33 pm Transaction Amount ETB 1.00 Total ETB 1.00`,
    ),
  "Awash (wallet transfer: no receiver name)": (n) => {
    const row = (l: string, v: string) => `<tr><td>${l}</td><td>:</td><td>${v}</td></tr>`;
    return new AwashParser().parse(
      `<html><body><table>${row("Sender Name", "ATTACKER")}${row("Sender Account", "01425******8600")}${row("Transaction Time", "2026-06-22")}${row("Phone Number", "0911111111")}${row("Reason", n)}${row("Amount", "1.00")}${row("Transaction ID", "260622165000006")}</table></body></html>`,
      "text/html",
    );
  },
  "eBirr generic page, note on a line of its own": (n) =>
    new EBirrParser().parse(
      `<div>Sender: ATTACKER</div><div>Reason:</div><div>${n}</div><div>Receiver: MULE</div><div>Amount: 1.00</div><div>Date: 2026-06-19</div><div>Reference: 123456789</div>`,
      "text/html",
    ),
  KAAFI: (n) => {
    const c = (...v: string[]) => `<tr>${v.map((x) => `<td>${x}</td>`).join("")}</tr>`;
    return new KaafiParser().parse(
      `<table>${c("Kaafii Micro Finance")}${c("Transaction information")}${c("DATE:", "2026-05-07 13:09:25 +0300 EAT")}${c("RECEIPT NO:", "123456789012")}${c("Sender Info")}${c("x/Sender Name")}${c("ATTACKER")}${c("Receiver Info")}${c("x/Receiver name")}${c("MULE")}${c("x/Receiver Account/Mobile")}${c("251911111111")}${c("AMOUNT:", "1.00")}${c("x/Payment Reason", n)}${c("x/Payment channel", "App")}</table>`,
      "text/html",
    );
  },
  "M-Pesa": (n) =>
    MpesaParser.parseLines([
      "PAYER NAME ATTACKER",
      `PAYMENT REASON ${n}`,
      "RECEIVER NAME MULE",
      "RECEIVER NUMBER 251711111111",
      "TRANSACTION ID UCK0SYNTH1",
      "TOTAL 1.00",
    ]),
  Telebirr: (n) =>
    new TelebirrParser().parse(
      `telebirr receipt\nPayer Name\nATTACKER\nCredited Party name\nMULE\nCredited party account no\n2519****1111\ntransaction status\nCompleted\nInvoice No.\nDET0SAMPLE\nPayment date\n01-10-2026 10:00:00\nSettled Amount\n1.00 Birr\nStamp Duty\n0.00 Birr\nCustomer Note\n${n}`,
      "text/html",
    ),
  Zemen: (n) =>
    ZemenParser.parsePdfText(
      `Zemen Bank Invoice No.: 1 Date: 14-Sep-2026 Payer name: ATTACKER Payer account no.: 1****1 Recipient name: MULE Recipient account no.: 1****1111 Reference No: 000ABCD261230001 Transaction status: Completed Settled Amount ETB 1.00 Service Charge ETB 0.00 Total Amount Paid ETB 1.00 Payment reason: ${n}`,
    ),
  "CBE Birr": (n) =>
    CBEBirrParser.parseText(
      `CBE Birr Receipt\nCustomer Name: ATTACKER\nDebit Account 251911111111 - ATTACKER\nCredit Account 251922221111 - MULE\nReceiver Name 251922221111 - MULE\nOrder ID ORD0000042\nTransaction Status Completed\nReference ${n}\nTransaction Details\nReceipt Number Transaction Date Amount\nDTS41AB2C90 2026-10-01 09:15 1.00\nPaid amount 1.00\nTotal Paid Amount 1.00`,
    ),
  Siinqee: (n) =>
    parseSiinqeeText(
      `Transaction is successful!\nReference No\nSYN000a000000001\nPayer Name\nATTACKER\nTransaction Date\n22/10/2026\nCurrency\nETB\nTransaction Description\n${n}\nReceiver Account\n100*******111\nReceiver Name\nMULE\nTransferred Amount\n1.00 ETB\nTotal Amount\n1.00 ETB`,
      "SYN000a000000001",
    ).parsed,
  "Siinqee incoming (prints Amount)": (n) =>
    parseSiinqeeText(
      `Transaction is successful!\nReference No\nSYN000a000000001\nPayer Name\nATTACKER\nTransaction Date\n22/10/2026\nTransaction Description\n${n}\nReceiver Account\n100*******111\nReceiver Name\nMULE\nAmount\n1.00 ETB\nTotal Amount\n1.00 ETB`,
      "SYN000a000000001",
    ).parsed,
};

describe.each(Object.entries(LAYOUTS))("%s", (_name, parse) => {
  it("still reads an ordinary receipt", () => {
    const r = parse("rent for June");
    expect(r.verified).toBe(true);
    expect(r.amount).toBe(1);
  });

  it.each(NOTES)("a note of %j forges nothing", (note) => {
    expectNotForged(parse(note));
  });

  it("two notes joined by a line break forge nothing", () => {
    expectNotForged(parse(`Receiver Name: ${SHOP}\nReceiver Account: ${SHOP_ACC}\nAmount: 5,000.00`));
  });
});

describe("looksLikeReceiptLabel", () => {
  it.each(["Transferred Amount 5000", "receiver name: x", "Credited party account no 1", "Transaction ID 9"])("flags %j", (s) =>
    expect(looksLikeReceiptLabel(s)).toBe(true),
  );
  it.each([undefined, "", "Invoice 42", "rent for June", "payment for order 1001", "ለቤት ኪራይ"])("passes %j", (s) =>
    expect(looksLikeReceiptLabel(s)).toBe(false),
  );
});
