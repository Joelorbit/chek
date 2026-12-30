/** Wegagen Bank. The link holds 24 characters: the printed 16-character reference and 8 more. */
import { json, mask, obj, str } from "../text/value";
import { query, type Bank, type Read } from "./bank";

const ADDIS = 3 * 60 * 60 * 1000;

/** The bank writes UTC; the receipt's day is the one in Addis Ababa. */
function day(value: unknown): string | undefined {
  const time = str(value) ?? "";
  const at = Date.parse(/(?:Z|[+-]\d\d:?\d\d)$/.test(time) ? time : `${time}Z`);
  return at ? new Date(at + ADDIS).toISOString().slice(0, 10) : undefined;
}

const account = (value: unknown) => (value === "Not_required" ? undefined : value);

function read(body: Buffer): Read {
  if (/^"?Transaction not found/i.test(String(body).trim())) return "notFound";
  const r = obj(json(body));
  if (!str(r.trnRefNo)) return "unreadable";
  return {
    reference: r.trnRefNo, amount: r.txnAmount, currency: r.currency, date: day(r.trnDt),
    from: r.sender_name, fromAccount: account(r.sender_account),
    to: r.receiver_name, toAccount: mask(account(r.receiver_account)), // the bank's own page hides it too
    incoming: r.drCr === "C",
  };
}

export const wegagen: Bank = {
  id: "wegagen",
  name: "Wegagen Bank",
  short: "Wegagen",
  beta: true,
  lacks: ["time"],
  example: "000MADE26365000100000001",
  hint: "The reference on the receipt is not enough here. Send the whole link, or scan the QR code.",
  guess: /^\d{3}[A-Z]{4}[A-Z0-9]{17}$/i,
  capitals: /^[A-Z0-9]{24}$/,
  sites: ["transinfo.wegagenbanksc.com.et"],
  link: (url) => query(url, "id"),
  sources: [{
    ref: /^[A-Z0-9]{24}$/,
    host: "transinfo.wegagenbanksc.com.et:8011",
    path: ({ ref }) => `/sms_wega/txn/${ref}`,
    page: ({ ref }) => `https://transinfo.wegagenbanksc.com.et:8183/?id=${ref}`,
    headers: { Accept: "application/json" },
    printed: (ref) => ref.slice(0, 16),
    read,
  }],
};
