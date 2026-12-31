/** CBE Birr, the wallet of Commercial Bank of Ethiopia. Its receipts are PDFs. */
import { byLabel } from "../text/labels";
import { pdfAsRead } from "../text/pdf";
import { query, type Bank, type Read } from "./bank";

const EMPTY =
  "CBE Birr sent an empty receipt. The number or the payer's phone may be wrong: check both, or look at CBE Birr's own page.";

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
  // A wrong phone number and a made-up receipt give the same empty page, so it never means "not found".
  if (/ReportViewer|Telerik/.test(String(body.subarray(0, 100_000)))) return ["unreachable", EMPTY];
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

  sources: [{
    ref: /^[A-Z0-9]{10,11}$/,
    phone: true,
    host: "cbepay1.cbe.com.et",
    path: ({ ref, phone }) => `/aureceipt?TID=${ref}&PH=${phone}`,
    maxBytes: 5 * 1024 * 1024,
    read,
  }],
};
