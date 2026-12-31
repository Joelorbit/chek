/** Awash Bank. The link holds a code of its own; the receipt prints a transaction number instead. */
import { htmlRows } from "../text/html";
import { byCell } from "../text/labels";
import { first } from "../text/value";
import { last, PLAIN, type Bank, type Read } from "./bank";

/** Each kind of payment names its two sides in its own words. */
const customer = byCell({ name: "Customer Name", account: "Account No" });
const payment = byCell({
  date: "Transaction (?:Date|Time)", amount: "Amount",
  from: "Sender Name", fromAccount: "Sender Account|Source Account",
  to: "Receiver Name|Beneficiary Name|Merchant", toAccount: "Receiver Account|Beneficiary Account|Till Number",
  recipient: "Recipient", phone: "Phone Number",
  note: "Reason", reference: "Transaction ID",
}, "from", "reference");

function read(body: Buffer): Read {
  const rows = htmlRows(String(body));
  if (rows.flat().some((cell) => /invalid receipt|receipt not found/i.test(cell))) return "notFound";
  const start = rows.findIndex(([title]) => /^Transaction\/Payment Information/i.test(title));
  const f = payment(rows.slice(start));
  const payer = customer(rows.slice(0, start));
  if (start < 0 || !f || !payer) return "unreadable";
  return {
    ...f,
    from: first(f.from, payer.name), fromAccount: first(f.fromAccount, payer.account),
    toAccount: first(f.toAccount, f.recipient?.replace(/\/.*/, ""), f.phone), // "251911000042/WALLET"
  };
}

export const awash: Bank = {
  id: "awash",
  name: "Awash Bank",
  short: "Awash",
  example: "2NME04QX71-5B0000",
  guess: /^[A-Z0-9]{10,12}-[A-Z0-9]{6}$/i,

  sites: ["awashbank.com"],
  link(url) {
    const found = last(url);
    return found && { ref: found.ref.replace(/^-/, "") };
  },

  sources: [{ ref: PLAIN, host: "awashpay.awashbank.com:8225", path: ({ ref }) => `/-${ref}`, printed: false, read }],
};
