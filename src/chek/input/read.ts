/** Works out which bank to ask, and what to ask it, from anything a customer may send. */
import { banks, getBank, guessBanks } from "../banks";
import { on, split, type Ask, type Bank, type Source } from "../banks/bank";
import { refuse, type Refusal } from "../types";
import { linksIn, referenceIn } from "./text";

export interface Found {
  bank: Bank;
  source: Source;
  ask: Ask;
}

export interface Sent {
  receipt: string;
  bank?: string;
  account?: string;
  phone?: string;
}

type Known = Pick<Found, "bank" | "ask">;

const MAX = 8 * 1024;
const no = (error: string, field: Refusal["field"] = "receipt", more: Partial<Refusal> = {}) => refuse("input", error, { field, ...more });

/** A link is only read, never opened: chek builds the address itself, from what the bank's file says. */
function fromLink(link: string): Known | undefined {
  const url = URL.parse(link);
  if (!url) return;
  for (const bank of banks) {
    const ask = on(url, ...bank.sites) ? bank.link(url) : null;
    if (ask) return { bank, ask };
  }
}

function fromQr(text: string): Known | undefined {
  for (const bank of banks) {
    const ask = bank.qr?.(text);
    if (ask) return { bank, ask };
  }
}

/** A typed reference: spaces and dashes are how people read it, unless the bank uses them. */
function fromTyping(text: string, sent: Sent): Known | Refusal {
  const bare = text.replace(/[\s\p{Cf}]/gu, "");
  if (bare.length > 80) return no("No receipt was found in this text. Send the receipt link or its reference number.");
  const compact = bare.replace(/[\p{Pd}\u2212]/gu, "").toUpperCase();
  for (const bank of banks) {
    const ask = !sent.bank || bank === getBank(sent.bank) ? split(bank.whole, compact) : null;
    if (ask) return { bank, ask };
  }
  const fit = (bank: Bank) => (bank.capitals?.test(compact) ? compact : bare);

  if (sent.bank) {
    const bank = getBank(sent.bank);
    return bank ? { bank, ask: { ref: fit(bank) } } : refuse("unknownBank", "chek does not know this bank.", { field: "bank" });
  }
  const asSent = guessBanks(bare); // Awash has a dash of its own
  const likely = asSent.length ? asSent : guessBanks(compact);
  return likely.length === 1
    ? { bank: likely[0], ask: { ref: fit(likely[0]) } }
    : no("Which bank is this receipt from?", "bank", { choices: (likely.length ? likely : banks).map((bank) => bank.id) });
}

function complete({ bank, ask }: Known, sent: Sent): Found | Refusal {
  const ref = bank.capitals?.test(ask.ref.toUpperCase()) ? ask.ref.toUpperCase() : ask.ref;
  const source = bank.sources.find((s) => s.ref.test(ref));
  if (!source) return no(`${bank.short} receipts look different. ${bank.hint ?? `Send one like ${bank.example}.`}`);

  const { account: need } = source;
  const last = (account = "") => {
    const digits = account.replace(/[\s-]/g, "");
    return need && /^\d{1,32}$/.test(digits) && digits.length >= need.digits ? digits.slice(-need.digits) : undefined;
  };
  const mobile = (phone = "") => /^(?:\+?251|0)?([79]\d{8})$/.exec(phone.replace(/[\s()-]/g, ""))?.[1];

  const account = last(ask.account) ?? last(sent.account);
  if (need && !account) {
    const whose = need.of === "payer" ? "the account that paid" : "the account that was paid";
    return no(`${bank.short} finds this only with the last ${need.digits} digits of ${whose}. Send the link, the QR code or the whole SMS instead, and nothing else is needed.`, "account", { bank: bank.id });
  }
  const phone = mobile(ask.phone) ?? mobile(sent.phone);
  if (source.phone && !phone) return no(`${bank.short} also needs the payer's phone number.`, "phone", { bank: bank.id });

  return { bank, source, ask: { ref, account, phone: phone && `251${phone}`, payerAccount: last(ask.payerAccount), amount: ask.amount } };
}

/** eBirr's other receipt page. It only opens in Ethiopia, and nobody has shown chek one yet. */
const UNSEEN = "transactioninfo.ebirr.com";

export function read(sent: Sent): Found | Refusal {
  const raw = sent.receipt.trim();
  if (!raw) return no("Send a receipt link, a reference number, the bank's SMS or the text of a receipt QR.");
  if (raw.length > MAX) return no("This is too long to be a receipt.");

  // What the receipt says about its bank wins over what somebody chose.
  const links = linksIn(raw);
  const known = fromQr(raw) ?? links.map(fromLink).find(Boolean);
  if (known) return complete(known, sent);

  const unseen = links.find((link) => URL.parse(link)?.host === UNSEEN);
  if (unseen) return refuse("unreachable", "This link only opens inside Ethiopia. Open it on your phone: is the amount right, is it paid to you, is the date today?", { bankPage: unseen });
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)\S*$|^\S*\\\S*$/i.test(raw)) return no("chek does not know this link. Send the one from the bank's own app or SMS, or the reference number.");

  const typed = fromTyping((/\s/.test(raw) && referenceIn(raw)) || raw, sent);
  return "code" in typed ? typed : complete(typed, sent);
}
