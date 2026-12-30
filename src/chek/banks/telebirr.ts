/** Telebirr, Ethio telecom's wallet. Its page only opens on Ethiopian networks. */
import { htmlRows } from "../text/html";
import { byCell } from "../text/labels";
import { last, PLAIN, type Ask, type Bank, type Read } from "./bank";

const labels = byCell({
  from: "Payer Name", fromAccount: "Payer telebirr no",
  to: "Credited Party name", toAccount: "Credited party account no", bank: "Bank account number",
  status: "transaction status", reference: "Invoice No", date: "Payment date", amount: "Settled Amount",
  note: "Customer Note",
});

function read(body: Buffer): Read {
  const page = String(body);
  if (page.includes("This request is not correct")) return "notFound";
  const f = /telebirr receipt/i.test(page) ? labels(htmlRows(page)) : null;
  if (!f) return "unreadable";
  // Money sent on to a bank: the account it reached and the holder's name are in one cell.
  const [account = f.toAccount, ...holder] = f.bank?.split(" ") ?? [];
  return { ...f, toAccount: account, to: holder.join(" ") || f.to };
}

/** CRC-16/CCITT-FALSE. */
const checksum = (text: string) =>
  [...Buffer.from(text)].reduce((sum, byte) => {
    sum ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) sum = (sum << 1) ^ (sum & 0x8000 ? 0x11021 : 0);
    return sum;
  }, 0xffff);

/** A chain of tag, length and value, in hex. It ends where a length no longer fits. */
function* chain(hex: string, lengthOf: (two: string) => number) {
  for (let at = 0; at < hex.length; ) {
    const from = at + 4;
    const to = from + lengthOf(hex.slice(at + 2, from));
    if (!(to <= hex.length)) return;
    yield { tag: hex.slice(at, at + 2), value: hex.slice(from, to), from, to };
    at = to;
  }
}

/** Tag 81 holds the payment, and its own tag 00 the receipt number. The last tag is a checksum. */
function qr(text: string): Ask | null {
  const raw = text.replace(/\s/g, "");
  const inside = raw.length <= 1024 ? Buffer.from(raw, "base64").toString("latin1") : "";
  const hex = [inside, raw].find((s) => s.length <= 512 && /^(?:[\da-f]{2})+$/i.test(s)) ?? "";

  const parts = [...chain(hex, Number)];
  const end = parts.at(-1);
  const payments = parts.filter(({ tag }) => tag === "81");
  if (end?.tag !== "63" || end.to !== hex.length || payments.length !== 1) return null;
  if (parseInt(end.value, 16) !== checksum(hex.slice(0, end.from))) return null;

  const number = [...chain(payments[0].value, (two) => parseInt(two, 16) * 2)].find(({ tag }) => tag === "00");
  const ref = Buffer.from(number?.value ?? "", "hex").toString("latin1");
  return /^[A-Z0-9]{10}$/.test(ref) ? { ref } : null;
}

export const telebirr: Bank = {
  id: "telebirr",
  name: "Telebirr",
  short: "Telebirr",
  ethiopiaOnly: true,
  example: "DLV0SAMPLE",
  // Year (D is 2026), month (A to L), day (1 to 9, then A to V), and seven more.
  guess: /^[A-H][A-L][1-9A-V][A-Z0-9]{7}$/i,
  capitals: /^[A-Z0-9]{10}$/,
  dates: "dmy",
  sites: ["transactioninfo.ethiotelecom.et"],
  link: last,
  qr,
  sources: [{ ref: PLAIN, host: "transactioninfo.ethiotelecom.et", path: ({ ref }) => `/receipt/${ref}`, read }],
};
