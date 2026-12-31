/** Screenshots and photos. All of them are made up, and laid out like the SMS of the bank. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { banks } from "@/check/banks";
import { lookalikes, settle } from "@/check/input/letters";
import { readPhoto } from "@/check/input/photo";
import { read } from "@/check/input/read";
import { receiptIn } from "@/check/input/text";

const asks = (receipt: string) => read({ receipt }).found.map(({ bank, ask }) => ({ bank: bank.id, ref: ask.ref, account: ask.account }))[0];

describe("a picture is read to the letter:", () => {
  it.each([
    ["an SMS with 0 between letters", "mpesa.jpg", { bank: "mpesa", ref: "ULDTH0CN0N" }],
    ["a link over two lines", "abyssinia.jpg", { bank: "boa", ref: "FT263654O3DH", account: "97022" }],
    ["light letters on black", "telebirr-dark.jpg", { bank: "telebirr", ref: "DL2CC1YGLH" }],
    ["small and capital letters", "cbe-dark.jpg", { bank: "cbe", ref: "v2-sY5DSoesxQmYar7f" }],
    ["a photo of another phone", "of-a-screen.jpg", { bank: "telebirr", ref: "DLH624HMC6" }],
  ])("%s", async (_, name, expected) => {
    const seen = await readPhoto(readFileSync(new URL(`photos/${name}`, import.meta.url)).toString("base64"));
    expect(seen).toMatchObject({ from: "text" });
    expect(asks("receipt" in seen ? seen.receipt : "")).toEqual({ account: undefined, ...expected });
  }, 30_000);

  it("and an empty page or a strange one is no trouble", () => {
    const picture = { data: new Uint8Array(400), width: 10, height: 10 };
    const box = { x0: -5, y0: -5, x1: 50, y1: 50 };
    expect(settle(picture, null)).toBe("");
    const huge = { data: new Uint8Array(64), width: 1e6, height: 1e6 };
    const all = { x0: 0, y0: 0, x1: 1e6, y1: 1e6 };
    expect(settle(huge, [{ paragraphs: [{ lines: [{ words: [{ text: "DLV0SAMPLE", confidence: 90, bbox: all, symbols: [{ text: "D", bbox: all }] }] }] }] }])).toBe("DLV0SAMPLE");
    expect(settle(picture, [{ paragraphs: [{ lines: [{ words: [{ text: "DLV0SAMPLE", confidence: 90, bbox: box, symbols: [{ text: "D", bbox: box }] }] }] }] }])).toBe("DLV0SAMPLE");
  });
});

describe("the text of a picture", () => {
  it.each<[string, string, string]>([
    ["https://transactioninfo.ethiotelecom.et/r\neceipt/DLV0SAMPLE.\nThank you for using telebirr", "telebirr", "DLV0SAMPLE"],
    ["https://transactioninfo.ethiotelecom\n.et/receipt/DLV0SAMPLE.\nThank you for using telebirr", "telebirr", "DLV0SAMPLE"],
    ["https://apps.cbe.com.et:100/Branch\n\nReceipt/FT26365ABCDE&00006171\n\nFor feedback click the link\nhttps://forms.gle/MadeUp0000\n001", "cbe", "FT26365ABCDE 00006171"],
    ["https://mbreciept.cbe.com.et/v2-\nMadeUpMadeUp00000001 for feedback:\nhttps://forms.gle/MadeUp0000", "cbe", "v2-MadeUpMadeUp00000001"],
    ["https://mbreciept.cbe.com.et/v2-MadeUp\nMadeUp00000001\nfor feedback:", "cbe", "v2-MadeUpMadeUp00000001"],
    ["Receipt:\nhttps://cs.bankofabyssinia.com/slip\n[2trx=FT26365ABCDE12345\nFeedback:\nhttps://cs.bankofabyssinia.com/cs/\n2trx=DFT2636500000", "boa", "FT26365ABCDE 12345"],
    ["https://awashpay.awashbank.com:8\n225/-DEMOSAMPLE-1ABCDE\nRRR", "awash", "DEMOSAMPLE-1ABCDE"],
    ["https://receipt.dashensuperapp.com/rec\neipt/300WDTS263650001 Dashen Bank,\nAlways one step ahead.", "dashen", "300WDTS263650001"],
    ["https://share.zemenbank.com/rt/00\n001234108TEIN263650001/pdf\nZemen Bank", "zemen", "108TEIN263650001 00001234"],
    ["Receipt FT26365AB CDE&00006171", "cbe", "FT26365ABCDE 00006171"],
    ["https://apps.cbe.com.et:100/BranchRec\neipt/FT26365ABCDE& 00006171 For", "cbe", "FT26365ABCDE 00006171"],
    ["https://apps.cbe.com.et:100/BranchReceipt/FT26365ABCDE800006171", "cbe", "FT26365ABCDE 00006171"],
    ["https://awashpay.awashbank.com:8225\n[-DEMOSAMPLE-1ABCDE", "awash", "DEMOSAMPLE-1ABCDE"],
    ["https://awashpay.awashbank.com:8225/-)EMOSAMPLE-1ABCDE", "awash", "JEMOSAMPLE-1ABCDE"],
    ["https://share.zemenbank.com/rt/00\n001234108TEIN2636500X]/pdf", "zemen", "108TEIN2636500XJ 00001234"],
    ["with reference 108 TEIN263650001.\nhttps://share.zemenbank.com/rt/00\n001234108TEIN26365000 1/pdf", "zemen", "108TEIN263650001 00001234"],
  ])("%s", (text, bank, expected) => {
    const { ref, account, ...asked } = asks(receiptIn(text, banks) ?? "");
    expect({ ...asked, said: [ref, account].filter(Boolean).join(" ") }).toEqual({ bank, said: expected });
  });

  it("without a receipt in it is nothing", () => {
    for (const text of ["", "Thank you", "https://example.com/r\neceipt/ABC", "MARTA ALEMU 1,250.00 ETB"]) expect(receiptIn(text, banks)).toBeUndefined();
  });
});

it("one misread letter at a time is tried, and no other", () => {
  expect(lookalikes("DLVOSAMPLE")).toContain("DLV0SAMPLE");
  for (const other of lookalikes("DL0SAMPLE8")) expect([...other].filter((letter, i) => letter !== "DL0SAMPLE8"[i])).toHaveLength(1);
  expect(lookalikes("DLHHHHHH")).toEqual([]);
});
