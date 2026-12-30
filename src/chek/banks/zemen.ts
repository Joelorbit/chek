/** Zemen Bank. Its link begins with 8 digits, the end of the account that paid. Then comes the reference. */
import { byLabel } from "../text/labels";
import { pdfText } from "../text/pdf";
import { under, type Bank, type Read } from "./bank";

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

const shared = {
  host: "share.zemenbank.com",
  maxBytes: 5 * 1024 * 1024,
  printed: (ref: string) => ref.slice(-16),
  read: async (body: Buffer) => zemenText(await pdfText(body)),
};

export const zemen: Bank = {
  id: "zemen",
  name: "Zemen Bank",
  short: "Zemen",
  beta: true,
  lacks: ["time"],
  example: "108IBET263650001",
  guess: /^(\d{8})?[A-Z0-9]{16}$/i,
  sites: ["zemenbank.com"],
  link: (url) => under(url, "ft"),
  sources: [
    { ...shared, ref: /^\d{8}[A-Za-z0-9]{16}$/, path: ({ ref }) => `/ft/${ref}/pdf` },
    {
      ...shared,
      ref: /^[A-Za-z0-9]{16}$/,
      account: { digits: 8, of: "payer" },
      path: ({ ref, account }) => `/ft/${account}${ref}/pdf`,
    },
  ],
};
