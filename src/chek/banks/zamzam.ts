import { day, json, mask, obj, str } from "../text/value";
import { under, type Ask, type Bank, type Read } from "./bank";

const plainNumber = (ref: string) => ref.replace(/^0+(?=\d)/, "");

function read(body: Buffer, { ref }: Ask): Read {
  const answer = json(body);
  if (answer === null) return "notFound";
  const r = obj(answer);
  if (!str(r.id)) return "unreadable";
  if (str(r.id) !== plainNumber(ref)) return "mismatch";

  // The record belongs to one side: D when that side paid, C when it was paid.
  const holder = { name: r.name, account: r.acc_NUM };
  const other = { name: r.other_NAME, account: undefined };
  const side = str(r.drcr)?.toUpperCase();
  if (side !== "D" && side !== "C") return "unreadable";
  const [sender, receiver] = side === "D" ? [holder, other] : [other, holder];
  return {
    reference: r.reference, amount: r.amount, currency: r.currency, date: day(r.dt),
    from: sender.name, fromAccount: sender.account,
    to: receiver.name, toAccount: mask(receiver.account),
    incoming: side === "C",
  };
}

export const zamzam: Bank = {
  id: "zamzam",
  name: "ZamZam Bank",
  short: "ZamZam",
  beta: true,
  lacks: ["receiver", "time"],
  example: "12345678",
  hint: "Send the link, or only the number it ends with.",
  guess: /^\d{1,12}$/,
  sites: ["receipt.zamzambank.com.et"],
  link: (url) => under(url, "receipt"),
  sources: [{
    ref: /^\d{1,12}$/,
    host: "receipt-backend.zamzambank.com.et",
    path: ({ ref }) => `/api/v1/invoice/${plainNumber(ref)}`,
    page: ({ ref }) => `https://receipt.zamzambank.com.et/receipt/${plainNumber(ref)}`,
    // Not a secret: the bank's public receipt page sends the same one.
    headers: { Accept: "application/json", Authorization: `Basic ${Buffer.from("zzbmob:zzb@12#2024").toString("base64")}` },
    printed: false,
    read,
  }],
};
