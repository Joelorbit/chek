/** CBE Birr, the wallet of Commercial Bank of Ethiopia. Its receipts are PDFs. */
import { byLabel } from "../text/labels";
import { pdfAsRead } from "../text/pdf";
import { query, type Ask, type Bank, type Read } from "./bank";

const NOT_FOUND = "CBE Birr has no receipt with this number and this phone of the payer. Check both: one wrong digit is enough.";

const labels = byLabel({
  sender: "Debit Account", credit: "Credit Account", receiver: "Receiver Name", status: "Transaction Status",
  note: "Reference", details: "Transaction Details",
}, ["Order ID", "Paid amount"], "details");

/** "0911223344 - TIGIST ALEMU" */
const party = (s = "") => {
  const [, account, name] = /^([\d*+]{6,20})(?: ?- ?(.*))?$/.exec(s) ?? [];
  return { account, name: account ? name : s };
};

async function read(body: Buffer): Promise<Read> {
  // An empty page is its no, for a made-up number and for a wrong phone alike.
  if (/ReportViewer|Telerik/.test(String(body.subarray(0, 100_000)))) return ["notFound", NOT_FOUND];
  const f = labels(await pdfAsRead(body));
  const row = /\b([A-Z0-9]{10,11}) (\d{4}-\d\d-\d\d \d\d:\d\d(?::\d\d)?) ([\d,.]+)/.exec(f?.details ?? "");
  if (!f || !row) return "unreadable";

  const [sender, credit, receiver] = [f.sender, f.credit, f.receiver].map(party);
  // Beside a bank account the bank's name is printed, not the holder's.
  const wallet = /^(0|\+?251)[79]/.test(credit.account ?? "");
  return {
    reference: row[1], date: row[2], amount: row[3], status: f.status, note: f.note?.replace(/ ?:$/, ""),
    from: sender.name, fromAccount: sender.account,
    to: receiver.name || (wallet ? credit.name : undefined), toAccount: credit.account,
  };
}

export const cbebirr: Bank = {
  id: "cbebirr",
  name: "CBE Birr",
  short: "CBE Birr",
  beta: true,
  example: "DLV70MADE00",
  hint: "Send the 10 or 11 letters and digits from the SMS.",
  guess: /^[A-Z0-9]{11}$/i,
  capitals: /^[A-Z0-9]{10,11}$/,

  sites: ["cbepay1.cbe.com.et", "cbepay2.cbe.com.et"],
  link(url) {
    const found = query(url, "TID");
    return found && { ...found, phone: url.searchParams.get("PH") ?? undefined };
  },

  // The same pages twice, and often one of the two is down.
  sources: ["cbepay2.cbe.com.et", "cbepay1.cbe.com.et"].map((host) => ({
    ref: /^[A-Z0-9]{10,11}$/,
    phone: true,
    host,
    path: ({ ref, phone }: Ask) => `/aureceipt?TID=${ref}&PH=${phone}`,
    maxBytes: 5 * 1024 * 1024,
    read,
  })),
};
