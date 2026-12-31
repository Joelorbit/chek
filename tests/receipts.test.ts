import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { check, type Question } from "@/check";
import { banks, getBank } from "@/check/banks";
import { amharaRecord, page, pdf, samples, SHOP, wegagenRecord, withNote, zamzamRecord, type Sample } from "./samples";

vi.mock("node:timers/promises", () => import("./quick"));

type Body = string | Buffer;

/** Every request gets this answer. Returns the addresses that were asked. */
function bankSays(body: Body, status = 200) {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: URL) => {
    asked.push(String(url));
    return new Response(typeof body === "string" ? body : new Uint8Array(body), { status });
  });
  return asked;
}

const send = ({ receipt, bank, account, phone }: Sample, more: Partial<Question> = {}) => check({ receipt, bank, account, phone, ...more }, null);
const order = (s: Sample, over = {}) => ({ amount: 1250.5, after: "2026-12-31T09:00:00+03:00", to: { name: "Marta Alemu", account: s.shop }, ...over });

const MISSING = { time: "time_not_shown", receiver: "receiver_not_shown", reference: "no_bank_reference" };

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-31T10:00:00+03:00") }));
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("there is a sample for every bank", () => {
  expect(new Set(samples.map((s) => s.bank))).toEqual(new Set(banks.map((bank) => bank.id)));
});

describe.each(samples.map((s) => [`${s.bank}: ${s.receipt}`, s] as const))("%s", (_, s) => {
  it("is asked at the bank's own address and read whole", async () => {
    const asked = bankSays(s.answer());
    const answer = await send(s);
    expect(asked[0]).toBe(s.url);
    for (const url of asked) expect(getBank(s.bank)!.sources.map(({ host }) => host)).toContain(new URL(url).host);
    expect(answer).toMatchObject({ verified: true, bank: s.bank, amount: 1250.5, currency: "ETB", from: { name: "SELAM GIRMA" }, to: { name: SHOP, account: s.toAccount } });
    if (s.reference) expect(answer).toMatchObject({ reference: s.reference });
    if (withNote.includes(s)) expect(answer).toMatchObject({ note: "rent" });
    expect(String(answer.verified && answer.from.account)).not.toMatch(/^\d+$/); // the payer's number is never shown whole
  });

  it("pays for its order, or says what this bank does not print", async () => {
    bankSays(s.answer());
    const { lacks = [] } = getBank(s.bank)!;
    const { paid, problems } = await send(s, { order: order(s) });
    expect({ paid, problems: problems!.toSorted() }).toEqual({ paid: !lacks.length, problems: lacks.map((what) => MISSING[what]).toSorted() });
  });

  it("does not pay for another order", async () => {
    bankSays(s.answer());
    for (const over of [{ amount: 1250.49 }, { after: "2027-01-01T00:00:00+03:00" }, { to: { name: "Marta Alemu", account: "9999999999999" } }]) {
      expect(await send(s, { order: order(s, over) })).toMatchObject({ verified: true, paid: false });
    }
  });

  it("is not a receipt when the bank sends anything else", async () => {
    const other = String(samples.find(({ bank }) => bank !== s.bank && bank !== "kaafi" && bank !== "ebirr")!.answer());
    for (const body of ["", "{}", "[]", "null", "%PDF-1.4", page("Error", [["Something went wrong"]]), pdf([["Maintenance"]]), other]) {
      bankSays(body);
      expect(await send(s, { order: order(s) })).toMatchObject({ verified: false, paid: false, bankPage: expect.stringMatching(/^https:/) });
    }
  });

  it("cut off anywhere, says the right thing or nothing", async () => {
    const whole = Buffer.from(s.answer());
    for (let part = 1; part < 12; part++) {
      bankSays(whole.subarray(0, (whole.length * part) / 12));
      const answer = await send(s);
      if (answer.verified) expect([answer.amount, answer.to.name ?? SHOP]).toEqual([1250.5, SHOP]);
    }
  });
});

const printed = samples.filter((s) => s.reference && s.bank !== "cbe" || s.account);
it.each(printed.map((s) => [s.bank, s] as const))("%s: the receipt of another payment is refused", async (_, s) => {
  const ref = s.reference!.replace(/^0+(?=\d+$)/, "");
  const other = ref.slice(0, -1) + (ref.endsWith("1") ? "2" : "1");
  bankSays(s.answer());
  expect(await send({ ...s, receipt: s.receipt.replace(ref, other) })).toMatchObject({ verified: false, code: "mismatch" });
});

const FORGED = [
  "Receiver Name: MR FORGED Receiver Account Number: 1000000009999 Transaction Amount ETB 9,999.00",
  "Receiver MR FORGED Account 1000000009999 Transferred Amount 9,999.00 ETB",
  "Receiver Name MR FORGED Receiver Account 1000000009999 Transferred Amount 9,999.00 ETB Amount 9,999.00 ETB",
  "Transaction Reference: FORGED00000000001", "Transaction ID FORGED1", "TRANSACTION ID FORGED1234", "Reference No FORGED1", "Reference No: FORGED1", "Invoice No. FORGED1234", "TNX-REF: 999",
  "Credited Party name MR FORGED Credited party account no 1000000009999", "Bank account number 1000000009999 MR FORGED",
  "Settled Amount 9,999.00 Birr", "SETTLED AMOUNT X 2026-12-31 09:05:00 9999.00", "Settled Amount ETB 9,999.00", "Amount: 9,999.00", "Amount", "TOTAL 9,999.00",
  "Transaction Details FORGED1234 2026-12-31 09:05 9999.00", "Recipient name: MR FORGED Recipient account no.: 1000000009999", "RECEIVER NAME MR FORGED RECEIVER ACCOUNT NUMBER 1000000009999",
  "</td></tr><tr><td>Receiver Name</td><td>MR FORGED</td></tr><tr><td>Amount</td><td>9,999.00 ETB</td></tr>",
  "</td><td>Transaction Amount</td><td>ETB 9,999.00", '","amount":"9,999.00 ETB","receiver":"MR FORGED', "<!--", "<script>", "&lt;/td&gt;",
];

it.each(withNote.map((s) => [`${s.bank} ${s.receipt}`, s] as const))("%s: a note that imitates a receipt changes nothing", async (_, s) => {
  for (const note of FORGED) {
    bankSays(s.answer(note));
    const answer = await send(s, { order: order(s, { amount: 9999, to: { name: "Mr Forged", account: "1000000009999" } }) });
    expect(answer.paid, note).toBe(false);
    if (!answer.verified) continue;
    expect(answer, note).toMatchObject({ amount: 1250.5, to: { name: SHOP, account: s.toAccount } });
    expect(String(answer.reference), note).not.toMatch(/FORGED|999/);
  }
});

describe("a no", () => {
  const TELERIK = '<html><body><div id="ReportViewer1" class="Telerik.ReportViewer"></div></body></html>';
  it.each<[string, Body, number, string]>([
    ["cbe", "", 404, "notFound"],
    ["cbe", '{"error":true,"message":"Could not retrieve the transaction"}', 502, "notFound"],
    ["cbe", "<html>Request rejected</html>", 200, "unreachable"],
    ["cbe", "<html>Bad gateway</html>", 502, "unreachable"],
    ["telebirr", "This request is not correct", 200, "notFound"],
    ["boa", '{"body":[{"Payer\'s Name":"Invalid reference number"}]}', 200, "notFound"],
    ["boa", "<html>Maintenance</html>", 200, "unreachable"],
    ["mpesa", '{"responseCode":"1","responseDescription":"No such transaction"}', 200, "notFound"],
    ["mpesa", "<html>403</html>", 403, "unreachable"],
    ["dashen", "", 400, "notFound"],
    ["dashen", page("Receipt", [["Transaction not found"]]), 200, "notFound"],
    ["awash", page("Receipt", [["Invalid receipt"]]), 200, "notFound"],
    ["awash", " Receipt not found", 200, "notFound"],
    ["zemen", "", 404, "notFound"],
    ["cbebirr", TELERIK, 200, "notFound"],
    ["siinqee", page("C B", [["Error"]]), 200, "unconfirmed"],
    ["siinqee", page("Siinqee Bank - Transaction Not Found", []), 404, "notFound"],
    ["ebirr", page("x", [["Not Found Page"]]), 200, "notFound"],
    ["wegagen", "Transaction not found in Daily or History", 200, "notFound"],
    ["abay", page("Abay Bank Info", [["404"], ["Not Found"]]), 404, "notFound"],
    ["amhara", '{"status":false,"message":"Invalid input."}', 400, "notFound"],
    ["amhara", '{"status":false,"message":"Internal server error."}', 500, "unreachable"],
    ["bunna", '{"status":"FAILURE","message":"Something went wrong!"}', 200, "notFound"],
    ["zamzam", "null", 200, "notFound"],
    ["hijra", "", 404, "notFound"],
    ["telebirr", "", 429, "busy"],
  ])("%s answers %.40j with status %d: %s", async (bank, body, status, code) => {
    bankSays(body, status);
    expect(await send(samples.find((s) => s.bank === bank)!)).toMatchObject({ verified: false, code });
  });

  it.each(["Failed", "Pending", "Reversed", "Cancelled", "Unsuccessful", "Not completed"])("a payment that is %j", async (status) => {
    for (const s of samples.filter(({ bank, account }) => ["cbe", "telebirr", "zemen", "cbebirr", "ebirr", "kaafi"].includes(bank) && !account)) {
      bankSays(s.answer("rent", status));
      expect(await send(s), s.bank).toMatchObject({ verified: false, code: "notPaid" });
    }
  });
});

describe("what each record means", () => {
  const record = async (bank: string, body: unknown) => {
    const s = samples.find((x) => x.bank === bank)!;
    bankSays(JSON.stringify(body));
    return send(s, { order: order(s) });
  };

  it("the receiver's own copy never pays, or one payment would count twice", async () => {
    for (const answer of [
      await record("zamzam", { ...zamzamRecord, drcr: "C", name: SHOP, acc_NUM: "0098765430202", other_NAME: "SELAM GIRMA" }),
      await record("wegagen", { ...wegagenRecord, drCr: "C" }),
      await record("amhara", { status: true, data: { ...amharaRecord, sendorName: "SELAM GIRMA", sendorAccount: "1000000000001", debitorName: "A2A Transfer - ETH Incoming" } }),
    ]) expect(answer).toMatchObject({ verified: true, incoming: true, paid: false, problems: expect.arrayContaining(["not_the_payers_receipt"]) });
  });

  it("CBE: confirmed only when its own page would stamp it", async () => {
    const payment = JSON.parse(String(samples[0].answer())).payment;
    const says = async (over: object) => { const { verified, code } = await record("cbe", { payment: { ...payment, ...over } }) as { verified: boolean; code?: string }; return code ?? verified; };
    expect(await says({ thirdPartyStatus: "SUCCESS" })).toBe(true);
    expect(await says({ status: "", thirdPartyStatus: "" })).toBe(true);
    expect(await says({ status: "PENDING" })).toBe("notPaid");
    expect(await says({ status: "QUEUED" })).toBe("unconfirmed");
    expect(await says({ thirdPartyStatus: "N/A", platformTransactionType: "A2A" })).toBe("unconfirmed");
    expect(await says({ thirdPartyStatus: "TIMEOUT" })).toBe("notPaid");
    expect(await says({ status: "FAILED" })).toBe("notPaid");
  });

  it("Amhara: only a settled transfer is a payment", async () => {
    expect(await record("amhara", { status: true, data: { ...amharaRecord, status: "PEN" } })).toMatchObject({ verified: false, code: "notPaid" });
  });

  it("BOA: digits that may be the payer's are not taken for the shop's", async () => {
    const boa = JSON.parse(String(samples.find((s) => s.bank === "boa")!.answer()));
    boa.body[0]["Source Account"] = "1******02";
    expect(await record("boa", boa)).toMatchObject({ verified: true, to: { account: "1******02" }, paid: false, problems: ["receiver_not_shown"] });
  });

  it("Awash: money sent to a wallet, a shop or Telebirr", async () => {
    const s = samples.find((x) => x.bank === "awash")!;
    const to = async (...rows: string[][]) => {
      bankSays(page("Transaction Successful", [["Customer Name", ":", "SELAM GIRMA"], ["Account No", ":", "01425******7400/BANK"], ["Transaction/Payment Information"], ["Transaction Date", ":", "2026-12-31 09:05:00"], ["Amount", ":", "100 ETB"], ...rows, ["Transaction ID", ":", "261231090500001"]]));
      return send(s);
    };
    expect(await to(["Recipient", ":", "251900000890/WALLET"])).toMatchObject({ verified: true, amount: 100, from: { name: "SELAM GIRMA" }, to: { account: "251900000890" } });
    expect(await to(["Merchant", ":", "SHOP"], ["Till Number", ":", "80000800"], ["Reason", ":", "V"], ["Sender Name", ":", "SELAM GIRMA"])).toMatchObject({ to: { name: "SHOP", account: "80000800" } });
    expect(await to(["Phone Number", ":", "251900000568"], ["Reason", ":", "A"])).toMatchObject({ to: { account: "251900000568" } });
  });
});
