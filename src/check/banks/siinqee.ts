/** Siinqee Bank. It shows a receipt only about five times, so it is asked once. Most of its connections do not even speak https. */
import { byLabel } from "../text/labels";
import { receiptText } from "../text/pdf";
import { under, type Ask, type Bank, type Read } from "./bank";

const NOT_FOUND = "Siinqee has no such receipt. Large and small letters are not the same to Siinqee: copy the reference exactly, or ask for the link.";
const NOT_CONFIRMED = "Siinqee does not say that this payment is finished. Look at its own page before you hand anything over.";

const labels = byLabel({
  reference: "Reference No", fromAccount: "Payer Account", from: "Payer Name",
  date: "Transaction Date", currency: "Currency", note: "Transaction Description",
  toAccount: "Receiver Account", to: "Receiver Name", amount: "(?:Transferred )?Amount",
}, ["Amount in Words", "(?:Charge|VAT|Total) Amount", "Disaster Fund"], "toAccount", "to", "amount");

async function read(body: Buffer, { ref }: Ask): Promise<Read> {
  // The heading also separates the payment from the customer's phone and address, which are never shown.
  const [head, ...rest] = (await receiptText(body)).split("Transaction Details");
  const f = /transaction is successful/i.test(head) ? labels(rest.join("Transaction Details")) : null;
  if (!f) return ["unconfirmed", NOT_CONFIRMED];
  const reference = f.reference?.split(" ")[0];
  return reference === ref ? { ...f, reference, status: "Successful", incoming: /^incoming\b/i.test(f.from ?? "") } : "mismatch";
}

export const siinqee: Bank = {
  id: "siinqee",
  name: "Siinqee Bank",
  short: "Siinqee",
  beta: true,
  lacks: ["time"],
  example: "SQB100a263650001",
  hint: "Send the link, or the 16 characters after \"Ref:\" in the SMS, with large and small letters as they are.",
  guess: /^[A-Z0-9]{7}\d{5}[A-Z0-9]{4}$/i,
  dates: "dmy",
  sites: ["receipts.siinqeebank.com"],
  link: (url) => under(url, "generate"),
  sources: [{
    ref: /^[0-9A-Z]{3}[0-9A-Za-z]{4}\d{5}[0-9A-Z]{4}$/,
    host: "receipts.siinqeebank.com:871",
    path: ({ ref }) => `/generate/${ref}`,
    maxBytes: 5 * 1024 * 1024,
    tries: 1,
    slips: 40,
    printed: false, // compared here, because letter case matters
    onError: (status) => (status === 404 ? ["notFound", NOT_FOUND] : undefined),
    read,
  }],
};
