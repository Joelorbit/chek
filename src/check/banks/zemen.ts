/** Zemen Bank. Its link begins with 8 digits, the end of the account that paid. Then comes the reference. */
import { byLabel } from "../text/labels";
import { pdfText } from "../text/pdf";
import { split, under, type Ask, type Bank, type Read, type Source } from "./bank";

// Values are in Latin letters and the next label starts in Amharic, so that is where a value ends.
const labels = byLabel({
  from: "Payer name:", fromAccount: "Payer account no\\.:",
  to: "Recipient name:", toAccount: "Recipient account no\\.:",
  reference: "Reference No:", status: "Transaction status:", amount: "Settled Amount", note: "Payment reason:",
}, ["[\\u1200-\\u139f]", "Service Charge"]);

export function zemenText(text: string): Read {
  const f = text.includes("Zemen Bank") ? labels(text) : null;
  if (!f) return "unreadable";
  return {
    ...f,
    amount: /ETB.*/.exec(f.amount ?? "")?.[0],
    toAccount: f.toAccount?.split(" ")[0], // the bank's name follows it
    date: /Date\s?[:\u1361]\s?(\d{1,2}-[A-Za-z]{3}-\d{4})/.exec(text.split("Payer name:")[0])?.[1],
  };
}

/** Transfers to other banks are in one folder and everything else in another, and a reference does not say which for sure. */
const place = (likely: boolean): Source => ({
  ref: /^(?!\d{16})[A-Z0-9]{16}$/,
  account: { digits: 8, of: "payer" },
  host: "share.zemenbank.com",
  path: ({ ref, account }: Ask) => `/${/^...IBET/.test(ref) === likely ? "ft" : "rt"}/${account}${ref}/pdf`,
  maxBytes: 5 * 1024 * 1024,
  read: async (body) => zemenText(await pdfText(body)),
});

const WHOLE = /^(?<account>\d{8})(?<ref>(?!\d{16})[A-Z0-9]{16})$/i;

export const zemen: Bank = {
  id: "zemen",
  name: "Zemen Bank",
  short: "Zemen",
  beta: true,
  lacks: ["time"],
  example: "108IBET263650001",
  guess: /^[A-Z0-9]{7}\d{5}[A-Z0-9]{4}$/i,
  capitals: /^[A-Z0-9]{16}$/,
  sites: ["share.zemenbank.com"],
  link(url) {
    const found = under(url, "ft", "rt");
    return found && (split(WHOLE, found.ref) ?? found);
  },
  whole: WHOLE,
  sources: [place(true), place(false)],
};
