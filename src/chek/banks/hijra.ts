/** Hijra Bank and Rammis Bank send the same PDF from two hosts. */
import { byLabel } from "../text/labels";
import { pdfAsRead } from "../text/pdf";
import { query, type Ask, type Bank, type Read } from "./bank";

const labels = byLabel({
  fromAccount: "Sender Account:", from: "Sender Name:",
  toAccount: "Receiver Account:", to: "Receiver Name:",
  amount: "Amount:", reference: "TNX-REF:", note: "Remark:", date: "Date:",
}, ["(?:vat|serviceCharge|chargeCurrency|vatCurrency|serviceType):", "(?:Destination Bank|External RefNo|Channel|Total Debit Amount|Service Type):"], "date");

const number = (s = "") => s.replace(/\s/g, "").replace(/^0+/, "");

const reader = (name: string) => async (body: Buffer, { ref }: Ask): Promise<Read> => {
  const [head, ...rest] = (await pdfAsRead(body)).split("Payment Details");
  const f = head.slice(0, 300).includes(name) && head.includes("Transaction Receipt") ? labels(rest.join("Payment Details")) : null;
  if (!f) return "unreadable";
  // Hijra prints no reference at all. When there is one, it is a plain number.
  return f.reference && number(f.reference) !== number(ref) ? "mismatch" : f;
};

const bank = (id: string, name: string, short: string, example: string, host: string): Bank => ({
  id, name, short, example,
  beta: true,
  hint: "Scan the QR code, or send the number after refNo= in the link.",
  guess: /^\d{1,12}$/,
  sites: [host],
  link: (url) => query(url, "refNo"),
  sources: [{ ref: /^\d{1,12}$/, host, path: ({ ref }) => `/pdf?refNo=${ref}`, maxBytes: 5 * 1024 * 1024, printed: false, read: reader(name) }],
});

export const hijra: Bank = { ...bank("hijra", "Hijra Bank", "Hijra", "1234567", "receipt.hijradigital.com"), lacks: ["time", "reference"] };
export const rammis = bank("rammis", "Rammis Bank", "Rammis", "123456", "invoice.rammisbank.et");
