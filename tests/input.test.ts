/** What people paste, and what comes of it. */
import { createCipheriv } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { check } from "@/check";
import { banks, hosts } from "@/check/banks";
import { samples } from "./samples";

vi.mock("node:timers/promises", () => import("./quick"));

const CBE = "https://mbreciept.cbe.com.et/api/receipt/", OLD_CBE = "https://apps.cbe.com.et:100/?id=", TELEBIRR = "https://transactioninfo.ethiotelecom.et/receipt/";
const BOA = "https://cs.bankofabyssinia.com/api/onlineSlip/getDetails/?id=", DASHEN = "https://receipts.dashenbanksc.com/receipt/", AWASH = "https://awashpay.awashbank.com:8225/-";
const WEGAGEN = "https://transinfo.wegagenbanksc.com.et:8011/sms_wega/txn/", ZEMEN = "https://share.zemenbank.com/", CBEBIRR = "https://cbepay2.cbe.com.et/aureceipt?TID=";
const MPESA = "https://m-pesabusiness.safaricom.et/api/receipt/getReceipt?trxNo=", SIINQEE = "https://receipts.siinqeebank.com:871/generate/", AMHARA = "https://transaction.amharabank.com.et/";

afterEach(() => vi.unstubAllGlobals());

/** The first address that is asked, or what the person is asked instead. */
async function asks(receipt: string, more = {}): Promise<string> {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: URL) => {
    asked.push(String(url));
    throw Object.assign(new Error(), { code: "CERT_HAS_EXPIRED" }); // the one trouble that ends every try at once
  });
  const answer = await check({ receipt, ...more }, null);
  if (answer.verified) throw new Error("nobody confirmed this");
  for (const url of asked) expect(hosts).toContain(new URL(url).host);
  return asked[0] ?? answer.field ?? answer.code;
}

const boaQr = (row: string) => {
  const key = Buffer.from("2a2d8d55adc45759ae1f4aaeb5cf41d119ff635059e02fcd73e7c9b791496457", "hex");
  const cipher = createCipheriv("aes-256-cbc", key, "1234567890123456");
  return cipher.update(row, "utf8", "base64") + cipher.final("base64");
};
const dashenQr = (ref: string) => {
  const key = Buffer.from("a6ad5615fdcc45f1bc8ec322c3db1943", "hex");
  return `superappreceipt_${Buffer.from(Buffer.from(ref).map((byte, i) => byte ^ key[i])).toString("hex")}.${"0123456789abcdef".repeat(2)}`;
};
const TELEBIRR_QR = "80180002060102910201318124000A444C563753484F45533163043D76";

describe("finds the bank and the reference in", () => {
  it.each<[string, string, string, object?]>([
    ["a CBE link", "https://mbreciept.cbe.com.et/fHCxMadeUp000001", `${CBE}fHCxMadeUp000001`],
    ["a newer CBE link", "https://mbreciept.cbe.com.et/v2-Made_Up-Token0001", `${CBE}v2-Made_Up-Token0001`],
    ["an older CBE link", "https://apps.cbe.com.et:100/?id=FT26365ABCDE00006171", `${OLD_CBE}FT26365ABCDE00006171`],
    ["a CBE branch link", "https://apps.cbe.com.et:100/BranchReceipt/FT26365ABCDE&00006171", `${OLD_CBE}FT26365ABCDE00006171`],
    ["a CBE branch link without its port", "apps.cbe.com.et/BranchReceipt/FT26365ABCDE&00006171.", `${OLD_CBE}FT26365ABCDE00006171`],
    ["a CBE branch link with a language", "https://apps.cbe.com.et:443/BranchReceipt/?id=FT26365ABCDE00006171&lang=en", `${OLD_CBE}FT26365ABCDE00006171`],
    ["the end of a CBE branch link", "FT26365ABCDE&00006171", `${OLD_CBE}FT26365ABCDE00006171`],
    ["a CBE reference and an account in groups", "FT26365ABCDE 0000 6171", `${OLD_CBE}FT26365ABCDE00006171`],
    ["a CBE reference in small letters, with the whole account", "ft26365abcde", `${OLD_CBE}FT26365ABCDE00006171`, { bank: "cbe", account: "1000 0000 06171" }],
    ["a CBE SMS", "Dear Selam, You have transfered ETB 500.00 to Marta on 31/12/2026. Your Ref. No FT26365ABCDE. For receipt https://apps.cbe.com.et:100/?id=FT26365ABCDE00006171 Thank you.", `${OLD_CBE}FT26365ABCDE00006171`],
    ["a CBE SMS that also asks for feedback", "You have received ETB 500.00 from account 1********1111. Thanks for Banking with CBE. https://mbreciept.cbe.com.et/v2-MadeUpToken01 for feedback: https://forms.gle/MadeUpForm0000001", `${CBE}v2-MadeUpToken01`],
    ["a Telebirr number", "DLV0SAMPLE", `${TELEBIRR}DLV0SAMPLE`],
    ["a Telebirr number with spaces and small letters", " dlv0 samp le ", `${TELEBIRR}DLV0SAMPLE`],
    ["a Telebirr link without https", "transactioninfo.ethiotelecom.et/receipt/DLV0SAMPLE", `${TELEBIRR}DLV0SAMPLE`],
    ["a Telebirr SMS", "Dear Selam\nYou have transferred ETB 100.00 to Marta (2519****0002). Your transaction number is DLV0SAMPLE. To download your payment information please click this link: https://transactioninfo.ethiotelecom.et/receipt/DLV0SAMPLE.", `${TELEBIRR}DLV0SAMPLE`],
    ["a Telebirr SMS without its link", "You have received ETB 100.00 from Selam. Your transaction number is DLV0SAMPLE. Your balance is ETB 5,000.00.", `${TELEBIRR}DLV0SAMPLE`],
    ["a Telebirr link with another site in front, that opens Telebirr all the same", "https://evil.et@transactioninfo.ethiotelecom.et/receipt/DLV0SAMPLE", `${TELEBIRR}DLV0SAMPLE`],
    ["a Telebirr number of letters only", "Your transaction number is DLVSHOESAB. Your current balance is ETB 5.00.", `${TELEBIRR}DLVSHOESAB`],
    ["a Telebirr link that runs into the next sentence", "please click https://transactioninfo.ethiotelecom.et/receipt/DLV0SAMPLE.Thank you for using telebirr", `${TELEBIRR}DLV0SAMPLE`],
    ["a Telebirr link that runs into Amharic", "ደረሰኝ፦https://transactioninfo.ethiotelecom.et/receipt/DLV0SAMPLEን ይጫኑ", `${TELEBIRR}DLV0SAMPLE`],
    ["a Telebirr SMS in Amharic", "ብር 100.00 ለ Marta በ31/12/2026 ልከዋል። የሂሳብ እንቅስቃሴ ቁጥርዎ DLVSHOESAB ነው።", `${TELEBIRR}DLVSHOESAB`],
    ["a Telebirr SMS about money sent to a bank", "Your telebirr transaction number is DLV0SAMPLE and your bank transaction number is FT26365ABCDE.", `${TELEBIRR}DLV0SAMPLE`],
    ["a Telebirr QR", Buffer.from(TELEBIRR_QR).toString("base64"), `${TELEBIRR}DLV7SHOES1`],
    ["a Telebirr QR read as hex", TELEBIRR_QR, `${TELEBIRR}DLV7SHOES1`],
    ["a BOA code without its link", "FT26365ABCDE12302", `${BOA}FT26365ABCDE12302`],
    ["the same code in a message", "Dear customer, your receipt is ft26365abcde12302 thank you".toUpperCase(), `${BOA}FT26365ABCDE12302`],
    ["a BOA link", "https://cs.bankofabyssinia.com/slip/?trx=FT26365ABCDE12302", `${BOA}FT26365ABCDE12302`],
    ["a BOA SMS with a link for complaints", "Dear Selam, your account 1*****45 was debited with ETB 500.00. Feedback: https://cs.bankofabyssinia.com/cs/?trx=DFT2636500001 Receipt: https://cs.bankofabyssinia.com/slip/?trx=FT26365ABCDE12302", `${BOA}FT26365ABCDE12302`],
    ["a BOA QR", boaQr("1000000012345,PAYER,500.00,FT26365ABCDE,31/12/2026,1000000042302,SHOP"), `${BOA}FT26365ABCDE42302`],
    ["a Dashen link", "https://receipt.dashensuperapp.com/receipt/Within-Dashen-Transfer-B22WDTI263650001.pdf", `${DASHEN}B22WDTI263650001`],
    ["a Dashen link with a slash too many", "https://receipt.dashensuperapp.com/receipt//300WDTS2636500WM", `${DASHEN}300WDTS2636500WM`],
    ["a Dashen SMS", "Your Dashen Bank account 5123****0012 was debited with ETB 500.00. FT Ref: 300WDTS2636500WM", `${DASHEN}300WDTS2636500WM`],
    ["a Dashen QR", dashenQr("B22WDTI263650001"), `${DASHEN}B22WDTI263650001`],
    ["an Awash link", "https://awashpay.awashbank.com:8225/-2NME04QX71-5B0000", `${AWASH}2NME04QX71-5B0000`],
    ["an Awash code", "2NME04QX71-5B0000", `${AWASH}2NME04QX71-5B0000`],
    ["a longer Awash code", "You have transferred ETB 500 with Reference -2NME04QX71AB-5B0000", `${AWASH}2NME04QX71AB-5B0000`],
    ["a Wegagen QR", "Amount ETB-780.00 is Transferred From : A and To: B For more information, click here: https://transinfo.wegagenbanksc.com.et:8183/?id=000MADE26365000100000001 - Wegagen Bank.", `${WEGAGEN}000MADE26365000100000001`],
    ["an Amhara QR", '{"transactionId":"FT26365ABCDE","creditAccountNo":"1000000000002"}', `${AMHARA}FT26365ABCDE`],
    ["an Amhara SMS", "ETB 500.00 was sent to Marta. Ref: FT26365ABCDE. Amhara Bank", `${AMHARA}FT26365ABCDE`],
    ["a Siinqee SMS", "ETB 500.00 is debited from your account. Ref: SQB100a263650001. Siinqee Bank", `${SIINQEE}SQB100a263650001`],
    ["a CBE Birr link", "https://cbepay1.cbe.com.et/aureceipt?TID=DLV41AB2C90&PH=251911004321", `${CBEBIRR}DLV41AB2C90&PH=251911004321`],
    ["a CBE Birr SMS", "You have sent 500.00Br. to MARTA on 31/12/26 10:05,Txn ID DLV41AB2C90.Your CBE Birr account balance is 5.00Br. For Invoice use link https://cbepay1.cbe.com.et/aureceipt?TID=DLV41AB2C90&PH=251911004321", `${CBEBIRR}DLV41AB2C90&PH=251911004321`],
    ["a CBE Birr number and a phone", "DLV41AB2C90", `${CBEBIRR}DLV41AB2C90&PH=251911004321`, { bank: "cbebirr", phone: "+251 911-004-321" }],
    ["a Zemen reference and an account", "108IBET263650001", `${ZEMEN}ft/12345678108IBET263650001/pdf`, { bank: "zemen", account: "9912345678" }],
    ["a Zemen link of the other folder", "https://share.zemenbank.com/rt/12345678108ATCW2636500HM/pdf", `${ZEMEN}rt/12345678108ATCW2636500HM/pdf`],
    ["the end of a Zemen link", "12345678108ATCW2636500HM", `${ZEMEN}rt/12345678108ATCW2636500HM/pdf`],
    ["a Zemen SMS", "Zemen Bank: ETB 500.00 was debited with reference 108TEIN263650001. Receipt https://share.zemenbank.com/rt/12345678108TEIN263650001/pdf Rate us https://feedback.zemenbank.com?ref=108TEIN263650001", `${ZEMEN}rt/12345678108TEIN263650001/pdf`],
    ["a ZamZam number", "0012345678", "https://receipt-backend.zamzambank.com.et/api/v1/invoice/12345678", { bank: "zamzam" }],
    ["an M-Pesa receipt page", "https://m-pesabusiness.safaricom.et/receipt/ULV0SAMPLE", `${MPESA}ULV0SAMPLE`],
    ["an M-Pesa SMS", "ULV0SAMPLE Confirmed. ETB 500.00 sent to MARTA 251700000002 on 31/12/26 at 2:15 PM.", `${MPESA}ULV0SAMPLE`],
    ["an M-Pesa SMS in Amharic", "የ500.00 ብር ልከዋል። የገንዘብ ዝውውር መለያ ቁጥር ULV0SAMPLE ነው።", `${MPESA}ULV0SAMPLE`],
    ["a link of another bank than the one chosen", "https://mbreciept.cbe.com.et/fHCxMadeUp000001", `${CBE}fHCxMadeUp000001`, { bank: "telebirr" }],
  ])("%s", async (_, receipt, url, more) => expect(await asks(receipt, more)).toBe(url));
});

describe("asks the person", () => {
  it.each<[string, string, string, object?]>([
    ["for the bank, when several fit", "1234567", "bank"],
    ["for the bank, when none fits", "HELLO123", "bank"],
    ["for a receipt, when a word is none", "HELLO", "receipt"],
    ["for a receipt, when a message has none", "Dear Selam, your Account 1*****6171 has been debited with ETB 500.00. Your Current Balance is ETB 5,000.00. Thank you for Banking with CBE! https://forms.gle/MadeUpForm0000001", "receipt"],
    ["for a receipt, when only the link for complaints is there", "Dear Selam, tell us more at https://cs.bankofabyssinia.com/cs/?trx=DFT2636500001", "receipt"],
    ["for the account, when the message names its bank", "Your account was credited with ETB 500.00. Ref No FT26365ABCDE. Thank you for Banking with CBE!", "account"],
    ["for the account", "FT26365ABCDE", "account", { bank: "boa" }],
    ["for a longer account", "FT26365ABCDE", "account", { bank: "cbe", account: "6171" }],
    ["for the phone", "DLV41AB2C90", "phone", { bank: "cbebirr" }],
    ["for a real phone", "DLV41AB2C90", "phone", { bank: "cbebirr", phone: "12345" }],
    ["for a receipt", "   ", "receipt"],
    ["for another reference", "ABC", "receipt", { bank: "cbe" }],
    ["for a reference, not a story", "hello my friend, I have sent you the money for the shoes yesterday, please look at your phone and send them", "receipt"],
    ["for a known bank", "DLV0SAMPLE", "bank", { bank: "nobank" }],
    ["to open eBirr's other page", "https://transactioninfo.ebirr.com/?id=1", "unreachable"],
  ])("%s", async (_, receipt, field, more) => expect(await asks(receipt, more)).toBe(field));

  it.each([
    ["1234567", ["zamzam", "hijra", "rammis"]],
    ["FT26365ABCDE", ["cbe", "boa", "amhara"]],
    ["You sent ETB 500.00 from CBE to Bank of Abyssinia. Ref FT26365ABCDE", ["cbe", "boa"]],
  ])("only about the banks that fit %s", async (receipt, choices) => expect(await check({ receipt }, null)).toMatchObject({ verified: false, field: "bank", choices }));
});

describe("a reference that several banks could have", () => {
  const dashen = samples.find(({ bank }) => bank === "dashen")!, siinqee = samples.find(({ bank }) => bank === "siinqee")!;
  /** Each host gives its own answer. Without one it stays silent. */
  const banksSay = (says: Record<string, () => Response>) => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: URL) => { asked.push(url.host); return says[url.host]?.() ?? new Promise(() => {}); });
    return asked;
  };
  const none = () => new Response("", { status: 404 }), down = () => new Response("", { status: 503 });
  const D = "receipts.dashenbanksc.com", S = "receipts.siinqeebank.com:871";

  it("is asked for at all of them, and the first one that has it is enough", async () => {
    const asked = banksSay({ [D]: () => new Response(String(dashen.answer())) });
    expect(await check({ receipt: dashen.receipt }, null)).toMatchObject({ verified: true, bank: "dashen" });
    expect(asked).toEqual([D, S]);
    banksSay({ [D]: none, [S]: () => new Response(String(siinqee.answer())) });
    expect(await check({ receipt: "SQB100a263650001" }, null)).toMatchObject({ verified: true, bank: "siinqee" });
  });

  it("only when nobody has it is the person asked", async () => {
    for (const silent of [none, down]) {
      banksSay({ [D]: none, [S]: silent });
      expect(await check({ receipt: "108TEIN263650001" }, null)).toMatchObject({ code: "input", field: "bank", choices: ["dashen", "zemen", "siinqee"] });
    }
  });

  it("is asked for with the accounts of the order", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: URL) => { asked.push(String(url)); return new Response("", { status: 404 }); });
    const order = { amount: 500, after: "2026-12-31T00:00:00+03:00", to: { name: "Shop", account: "1000000042302" } };
    expect(await check({ receipt: "FT26365ABCDE", order }, null)).toMatchObject({ paid: false, field: "bank" });
    expect(asked).toEqual([`${OLD_CBE}FT26365ABCDE00042302`, `${BOA}FT26365ABCDE42302`, `${AMHARA}FT26365ABCDE`]);
  });
});

describe("a bank that keeps receipts in two places", () => {
  const zemen = samples.find(({ bank }) => bank === "zemen")!;
  const both = async (ft: Response, rt: Response) => {
    vi.stubGlobal("fetch", async (url: URL) => (url.pathname.startsWith("/ft/") ? ft : rt).clone());
    return check({ receipt: zemen.receipt.replace("/ft/", "/rt/") }, null);
  };
  const receipt = () => new Response(new Uint8Array(zemen.answer() as Buffer)), status = (code: number) => new Response("", { status: code });

  it("has it when one of them has it, and has it not when both say so", async () => {
    expect(await both(receipt(), status(404))).toMatchObject({ verified: true, bankPage: expect.stringContaining("/ft/") });
    expect(await both(status(404), receipt())).toMatchObject({ verified: true, bankPage: expect.stringContaining("/rt/") });
    expect(await both(status(404), status(404))).toMatchObject({ code: "notFound" });
    expect(await both(status(404), status(502))).toMatchObject({ code: "unreachable" });
  });
});

describe("a hostile receipt", () => {
  it("is not even looked at when it is too long", async () => {
    expect(await check({ receipt: "https://transactioninfo.ethiotelecom.et/receipt/DLV0SAMPLE ".repeat(150) }, null)).toMatchObject({ code: "input", error: "This is too long to be a receipt." });
  });

  it.each([
    "https://evil.et/receipt/DLV0SAMPLE", "http://169.254.169.254/latest/meta-data", "http://localhost:3000/api", "file:///etc/passwd", "javascript:alert(1)", "//evil.et/x",
    "https://transactioninfo.ethiotelecom.et.evil.et/receipt/DLV0SAMPLE", "https://eviltransactioninfo.ethiotelecom.et.co/receipt/DLV0SAMPLE",
    "https://transactioninfo.ethiotelecom.et@evil.et/receipt/DLV0SAMPLE", "https://evil.et\\@transactioninfo.ethiotelecom.et/receipt/DLV0SAMPLE",
    "https:evil.et/receipt/DLV0SAMPLE", "https://evil.et/?next=https://transactioninfo.ethiotelecom.et", "https://receipt.ebirr.com/siinqee/made0up1", "https://receipt.ebirr.com/nib/../../admin",
  ])("%s is never opened", async (receipt) => {
    for (const bank of [undefined, "telebirr", "dashen", "awash", "ebirr"]) expect(await asks(receipt, { bank })).toMatch(/^(receipt|bank|wrongLink)$/);
  });

  it.each([
    "https://transactioninfo.ethiotelecom.et.evil.et/receipt/DLV0SAMPLE", "https://transactioninfo.ethiotelecom.et@evil.et/receipt/DLV0SAMPLE", "https://evil.et/transactioninfo.ethiotelecom.et/receipt/DLV0SAMPLE",
    "evil.et/?url=https%3A%2F%2Ftransactioninfo.ethiotelecom.et%2Freceipt%2FDLV0SAMPLE", "I paid you: https://evil.et/transactioninfo.ethiotelecom.et/receipt/DLV0SAMPLE number DLV0SAMPLE",
  ])("%s only looks like Telebirr's link", async (receipt) => {
    const answer = await check({ receipt }, null);
    expect(answer).toMatchObject({ verified: false, paid: false, code: "wrongLink" });
    expect(JSON.stringify(answer)).not.toContain("evil"); // a bot may show our sentence, and with it a link
  });

  it("cannot change the address of any bank", async () => {
    const more = { account: "1000000006171", phone: "0911004321" };
    for (const { id } of banks) {
      for (const ref of ["../../admin", "a/../b", "a/b", "ABCDEFGH?x=1", "ABCDEFGH#x", "ABCDEFGH&PH=1", "ABCDEFGH%2F..", "ABCDEFGH%00", "ABCD\u0000EFGH", "ABCD\nEFGH/", "ABCDEFGHIJ..", "．．／ＡＢＣＤ", "@evil.et", ":80/", "x".repeat(79)]) {
        const url = await asks(ref, { ...more, bank: id });
        if (url.startsWith("https:")) expect(url.slice(8), `${id} ${ref}`).not.toMatch(/\.\.|\\|%(?!2B|2F|3D)|[#@\s]|\/\/|x=1/i);
      }
    }
  });

  it.each([
    ["damaged Telebirr QR", TELEBIRR_QR.replace("444C", "444D")],
    ["Telebirr QR with two payments", "8101A8101A6304FFFF"],
    ["Dashen QR hiding a path", dashenQr("../../../../admin")],
    ["BOA QR hiding a path", boaQr("1000000012345,PAYER,500.00,../../admin,31/12/2026,1000000042302,SHOP")],
    ["BOA QR without an amount", boaQr("1000000012345,PAYER,lots,FT26365ABCDE,31/12/2026,1000000042302,SHOP")],
    ["BOA QR with hidden accounts", boaQr("1****12345,PAYER,500.00,FT26365ABCDE,31/12/2026,1****42302,SHOP")],
    ["Amhara QR with more in it", '{"transactionId":"FT26365ABCDE","url":"https://evil.et"}'],
  ])("%s asks nobody", async (_, receipt) => expect(await asks(receipt)).toMatch(/^(receipt|bank|account)$/));

  it("is read in no time, however long and odd", async () => {
    const start = performance.now();
    for (const piece of ["A", "1", " ", "a.", "a-", "https://a.", "FT", "Ref No ", "receipt:\n", "0911", "=", "\u200b", "(", "<td>", '{"a":', "superappreceipt_"]) {
      await asks(piece.repeat(8192 / piece.length));
      await asks(`${piece.repeat(8000 / piece.length)} !`);
    }
    expect(performance.now() - start).toBeLessThan(2000);
    expect(await asks("A".repeat(8193))).toBe("receipt");
  });
});

describe("an account that the order names is not asked for", () => {
  const asksWith = async (question: object, says: (url: string) => object) => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: URL) => { asked.push(String(url)); return Response.json(says(String(url))); });
    const to = [{ name: "Shop", account: "0911000042" }, { name: "Shop", account: "1000000042302" }, { name: "Shop", account: "2000000077777" }];
    return { asked, answer: await check({ order: { amount: 500, after: "2026-12-31T00:00:00+03:00", to }, ...question }, null) };
  };
  const none = { body: [{ "Payer's Name": "Invalid reference number" }] };
  const slip = { body: [{ "Transaction Reference": "FT26365ABCDE", "Transferred Amount": "500", "Receiver's Name": "SHOP", "Receiver's Account": "1******77", "Source Account": "1******45" }] };

  it("each bank account is tried, a phone number is not", async () => {
    const { asked, answer } = await asksWith({ receipt: "FT26365ABCDE", bank: "boa" }, (url) => (url.endsWith("77777") ? slip : none));
    expect(asked).toEqual([`${BOA}FT26365ABCDE42302`, `${BOA}FT26365ABCDE77777`]);
    expect(answer).toMatchObject({ verified: true, amount: 500, to: { account: "1***77777" } });
  });

  it("only when none of them fits is the person asked", async () => {
    expect((await asksWith({ receipt: "FT26365ABCDE", bank: "boa" }, () => none)).answer).toMatchObject({ verified: false, paid: false, field: "account" });
    expect((await asksWith({ receipt: "FT26365ABCDE", bank: "boa", account: "12345" }, () => none)).asked).toEqual([`${BOA}FT26365ABCDE12345`]);
  });
});

describe("Abyssinia keeps some receipts under the account that paid", () => {
  const qr = boaQr("1000000012345,PAYER,500.00,FT26365ABCDE,31/12/2026,1000000042302,SHOP");
  const run = async (says: (url: string) => object | Error) => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: URL) => {
      asked.push(String(url).slice(-5));
      const said = says(String(url));
      if (said instanceof Error) throw Object.assign(said, { code: "CERT_HAS_EXPIRED" });
      return Response.json({ body: [said] });
    });
    return { answer: await check({ receipt: qr }, null), asked };
  };
  const none = { "Payer's Name": "Invalid reference number" };
  const slip = (amount: string) => ({ "Transaction Reference": "FT26365ABCDE", "Transferred Amount": amount, "Receiver's Name": "SHOP", "Receiver's Account": "1******02", "Source Account Name": "PAYER", "Source Account": "1******45" });

  it("so a QR is tried with both", async () => {
    const { answer, asked } = await run((url) => (url.endsWith("12345") ? slip("500.00") : none));
    expect(asked).toEqual(["42302", "12345"]);
    expect(answer).toMatchObject({ verified: true, amount: 500, to: { account: "1******02" } });
  });

  it("but never says more than the bank does", async () => {
    expect((await run(() => none)).answer).toMatchObject({ verified: false, code: "notFound" });
    expect((await run((url) => (url.endsWith("12345") ? slip("5.00") : none))).answer).toMatchObject({ verified: false, code: "mismatch" });
    expect((await run((url) => (url.endsWith("12345") ? new Error() : none))).answer).toMatchObject({ verified: false, code: "unreachable" });
    const down = await run(() => new Error());
    expect(down).toMatchObject({ asked: ["42302", "12345"], answer: { verified: false, code: "unreachable" } });
    expect(down.answer).not.toHaveProperty("amount"); // what the QR claims is not repeated
  });
});
