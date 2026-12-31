/** Dashen Bank. The same receipt comes as a web page or as a PDF. */
import { byLabel } from "../text/labels";
import { receiptText } from "../text/pdf";
import { amountFirst } from "../text/value";
import { last, PLAIN, type Ask, type Bank, type Read } from "./bank";

const NOT_FOUND = "Dashen has no such receipt. Send the 16 characters of the FT Ref, like B22WDTI263650001. The longer Transaction Ref does not work.";

const labels = byLabel({
  from: "Sender Name:", fromAccount: "Sender Account Number:",
  note: "Narrative:",
  to: "Receiver Name:", toAccount: "Receiver Account Number:",
  reference: "Transaction Reference:", date: "Transaction Date:", amount: "Transaction Amount",
}, ["Transaction Channel:", "Service Type:", "Beneficiary Bank Name:", "Instituti?on Name:", "Transfer Reference:", "Transaction Details"],
  "to", "toAccount", "reference", "date", "amount");

async function read(body: Buffer): Promise<Read> {
  const text = await receiptText(body);
  if (/transaction not found/i.test(text.slice(0, 4096))) return ["notFound", NOT_FOUND];
  const f = text.includes("Dashen Bank") ? labels(text) : null;
  if (!f?.from || !f.to) return "unreadable";
  return { ...f, amount: amountFirst(f.amount) };
}

// The key every copy of Dashen's app holds.
const KEY = Buffer.from("a6ad5615fdcc45f1bc8ec322c3db1943", "hex");

function qr(text: string): Ask | null {
  const hidden = /^superappreceipt_([\da-f]{32})\.[\da-f]{32}$/i.exec(text.replace(/\s/g, ""))?.[1] ?? "";
  const ref = Buffer.from(Buffer.from(hidden, "hex").map((byte, i) => byte ^ KEY[i])).toString("latin1");
  return /^[A-Z0-9]{16}$/i.test(ref) ? { ref } : null;
}

export const dashen: Bank = {
  id: "dashen",
  name: "Dashen Bank",
  short: "Dashen",
  example: "B22WDTI263650001",
  guess: /^[A-Z0-9]{16}$/i,
  capitals: /^[A-Z0-9]{16}$/,

  sites: ["dashensuperapp.com", "dashenbanksc.com"],
  link(url) {
    const found = last(url);
    return found && { ref: found.ref.replace(/^Within-Dashen-Transfer-|\.pdf$/gi, "") };
  },
  qr,

  sources: [{
    ref: PLAIN,
    host: "receipts.dashenbanksc.com",
    path: ({ ref }) => `/receipt/${ref}`,
    onError: (status) => (status === 400 || status === 404 ? ["notFound", NOT_FOUND] : undefined),
    read,
  }],
};
