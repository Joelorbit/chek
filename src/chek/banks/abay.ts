/** Abay Bank. The link holds the 16-character reference and 11 more digits. */
import { htmlRows } from "../text/html";
import { byCell } from "../text/labels";
import { under, type Bank, type Read } from "./bank";

const labels = byCell({
  from: "Payer Name", fromAccount: "Payer Account",
  to: "Receiver Name", toAccount: "Receiver Account",
  reference: "Reference No", date: "Date", note: "Remark", amount: "Amount",
}, "amount");

function read(body: Buffer): Read {
  const rows = htmlRows(String(body));
  const start = rows.findIndex(([title]) => title === "Transaction Details");
  return (start >= 0 && labels(rows.slice(start))) || "unreadable";
}

export const abay: Bank = {
  id: "abay",
  name: "Abay Bank",
  short: "Abay",
  beta: true,
  lacks: ["time"],
  example: "000FTRM26365000100000000001",
  hint: "The reference on the receipt is not enough here. Send the whole link, or scan the QR code.",
  guess: /^\d{3}[A-Z]{4}\d{20}$/i,
  capitals: /^[A-Z0-9]{16}\d{11}$/,
  dates: "dmy",
  sites: ["abaymobile.com.et"],
  link: (url) => under(url, "info", "download-pdf", "download-png", "vat"),
  sources: [{
    ref: /^[A-Z0-9]{16}\d{11}$/,
    host: "abaymobile.com.et",
    path: ({ ref }) => `/info/${ref}`,
    maxBytes: 5 * 1024 * 1024, // its pictures are inside the page
    printed: (ref) => ref.slice(0, 16),
    read,
  }],
};
