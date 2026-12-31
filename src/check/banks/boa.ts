/** Bank of Abyssinia. Its server finds nothing without 5 digits more: how one of the two accounts ends. */
import { createDecipheriv } from "node:crypto";
import { first, json, money, obj, str } from "../text/value";
import { PLAIN, query, split, type Ask, type Bank, type Read } from "./bank";

const NOT_FOUND =
  "Abyssinia finds nothing with this reference and these 5 digits. If the reference is right, try how the other account on the receipt ends.";
const NO_ANSWER = "Abyssinia sent something that is not a receipt. That passes, so try again in a minute.";

/** Whether these digits can be the end of an account that is partly hidden. */
const fits = (shown: unknown, digits: string) => digits.endsWith(/\d*$/.exec(str(shown) ?? "")![0]);

function read(body: Buffer, { account = "" }: Ask): Read {
  const rows = obj(json(body)).body;
  const r = obj(Array.isArray(rows) ? rows[0] : null);
  if (r["Payer's Name"] === "Invalid reference number") return ["notFound", NOT_FOUND];
  if (!r["Transaction Reference"]) return ["unreachable", NO_ANSWER];

  // It prints "1******45", but the 5 digits it was asked with belong to one of the two accounts.
  // When that cannot be the payer's, it is the receiver's.
  const receiver = str(r["Receiver's Account"]);
  const known = !!receiver && fits(receiver, account) && !fits(r["Source Account"], account);
  return {
    reference: r["Transaction Reference"], amount: r["Transferred Amount"], currency: r.currency, date: r["Transaction Date"],
    from: first(r["Source Account Name"], r["Payer's Name"]), fromAccount: r["Source Account"],
    to: r["Receiver's Name"], toAccount: known ? receiver.slice(0, -account.length) + account : receiver,
    note: first(r["Payment Reference"], r.Narrative),
  };
}

// Every copy of the bank's app holds this key. So a QR proves nothing: it only says what to ask the bank.
const KEY = Buffer.from("2a2d8d55adc45759ae1f4aaeb5cf41d119ff635059e02fcd73e7c9b791496457", "hex");
const IV = "1234567890123456";

function qr(text: string): Ask | null {
  if (text.length < 80 || text.length > 4096 || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return null;
  try {
    const cipher = createDecipheriv("aes-256-cbc", KEY, IV);
    const row = (cipher.update(text, "base64", "utf8") + cipher.final("utf8")).split(",").map((value) => value.trim());
    const [payerAccount, , amount, ref, , account] = row;
    return row.length >= 7 && money(amount) ? { ref, account, payerAccount, amount: money(amount) } : null;
  } catch {
    return null;
  }
}

const WHOLE = /^(?<ref>FT[A-Z0-9]{10})(?<account>\d{5})$/i;
const OTHER_SLIP = /^(?<ref>(?!FT)[A-Z0-9]{2,30})(?<account>\d{5})$/i;

export const boa: Bank = {
  id: "boa",
  name: "Bank of Abyssinia",
  short: "Abyssinia",
  example: "FT26365SHOES",
  guess: /^[A-Z]{2}\d{5}[A-Z0-9]{5}$/i,
  capitals: /^[A-Z]{2}[A-Z0-9]{4,30}$/,
  dates: "dmy",

  sites: ["bankofabyssinia.com"],
  link(url) {
    if (!/slip/i.test(url.pathname)) return null; // the SMS also has a link for complaints, with a number that is not a receipt
    const found = query(url, "trx") ?? query(url, "id");
    return found && (split(WHOLE, found.ref) ?? split(OTHER_SLIP, found.ref) ?? found);
  },
  whole: WHOLE,
  qr,

  sources: [{
    ref: PLAIN,
    account: { digits: 5, of: "payer" },
    host: "cs.bankofabyssinia.com",
    tries: 3, // its server fails now and then, and answers a second later
    path: ({ ref, account }) => `/api/onlineSlip/getDetails/?id=${ref}${account}`,
    page: ({ ref, account }) => `https://cs.bankofabyssinia.com/slip/?trx=${ref}${account}`,
    read,
  }],
};
