/** Works out which bank to ask, and what to ask it, from anything a customer may send. */
import { banks, getBank } from "../banks";
import { on, split, type Ask, type Bank, type Source } from "../banks/bank";
import { refuse, type Refusal } from "../types";
import { linksIn, urlOf, whose } from "./text";

export interface Found {
  bank: Bank;
  source: Source;
  ask: Ask;
}

/** What can be asked right away, and what to tell the person when nobody has the receipt. */
export interface Plan {
  found: Found[];
  otherwise?: Refusal;
}

export interface Sent {
  receipt: string;
  bank?: string;
  account?: string;
  phone?: string;
  /** The seller's own accounts, from the order. They are tried before anybody is asked for one. */
  own?: string[];
}

type Known = Pick<Found, "bank" | "ask">;

const MAX = 8 * 1024;
const stop = (refusal: Refusal): Plan => ({ found: [], otherwise: refusal });
const no = (error: string, field: Refusal["field"] = "receipt", more: Partial<Refusal> = {}) => refuse("input", error, { field, ...more });
const whichBank = (fit: Bank[]) => no("Which bank is this receipt from?", "bank", { choices: fit.map(({ id }) => id) });

/** A link is only read, never opened: the address is built here, from what the bank's file says. */
function fromLink(url: URL): Known | undefined {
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

/** The bank whose address is written inside a link that opens something else. */
const imitated = (url: URL) =>
  banks.some(({ sites }) => on(url, ...sites)) ? undefined : banks.find(({ sites }) => sites.some((site) => url.href.toLowerCase().includes(site)));

const mobile = (phone = "") => /^(?:\+?251|0)?([79]\d{8})$/.exec(phone.replace(/[\s()-]/g, ""))?.[1];

function plan({ bank, ask }: Known, sent: Sent): Plan {
  const ref = bank.capitals?.test(ask.ref.toUpperCase()) ? ask.ref.toUpperCase() : ask.ref;
  const sources = bank.sources.filter((source) => source.ref.test(ref));
  if (!sources.length) return stop(no(`${bank.short} receipts look different. ${bank.hint ?? `Send one like ${bank.example}.`}`, "receipt", { bank: bank.id }));

  const { account: need, phone: calls } = sources[0]; // places for the same reference need the same
  const phone = mobile(ask.phone) ?? mobile(sent.phone);
  if (calls && !phone) return stop(no(`${bank.short} also needs the payer's phone number.`, "phone", { bank: bank.id }));

  const ends = (accounts: (string | undefined)[]) => accounts.flatMap((account = "") => {
    const digits = account.replace(/[\s-]/g, "");
    return need && /^\d{1,32}$/.test(digits) && digits.length >= need.digits ? [digits.slice(-need.digits)] : [];
  });
  const given = [ends([ask.account, ask.payerAccount]), ends([sent.account])].find((some) => some.length);
  const accounts = need ? given ?? ends(sent.own ?? []) : [undefined];

  const found = accounts.flatMap((account) => sources.map((source) => ({ bank, source, ask: { ref, account, phone: phone && `251${phone}`, amount: ask.amount } })));
  if (!need || given) return { found };
  const which = need.of === "payer" ? "the account that paid" : "the account that was paid";
  return { found, otherwise: no(`${bank.short} finds this only with the last ${need.digits} digits of ${which}. Send the link, the QR code or the whole SMS instead, and nothing else is needed.`, "account", { bank: bank.id }) };
}

/** eBirr's other receipt page. No name server we know has its address. */
const UNSEEN = "transactioninfo.ebirr.com";

export function read(sent: Sent): Plan {
  const raw = sent.receipt.trim();
  if (!raw) return stop(no("Send a receipt link, a reference number, the bank's SMS or the text of a receipt QR."));
  if (raw.length > MAX) return stop(no("This is too long to be a receipt."));

  // What the receipt says about its bank wins over what somebody chose.
  const alone = !/\s/.test(raw);
  const links = [...linksIn(raw), alone && urlOf(raw)].filter((url) => !!url);
  const known = fromQr(raw) ?? links.map(fromLink).find(Boolean);
  if (known) return plan(known, sent);

  const unseen = links.find((url) => url.host === UNSEEN);
  if (unseen) return stop(refuse("unreachable", "We cannot open this eBirr page. Open it on your phone: is the amount right, is it paid to you, is the date today?", { bankPage: unseen.href }));
  const posing = links.map(imitated).find(Boolean);
  if (posing) return stop(refuse("wrongLink", `This is not ${posing.short}'s link. It only has ${posing.short}'s address written in it, and opens something else.`));
  if (alone && (links.length || /^\/\/|\\/.test(raw))) return stop(no("We do not know this link. Send the one from the bank's own app or SMS, or the reference number."));

  if (sent.bank && !getBank(sent.bank)) return stop(refuse("unknownBank", "We do not know this bank.", { field: "bank" }));
  const { ref, banks: likely } = whose(raw, banks, sent.bank && getBank(sent.bank)!.id);
  if (!ref || (!likely.length && !(alone && /\d/.test(raw)))) return stop(no("There is no receipt in this text. Send the receipt link, or the reference number."));
  if (!likely.length) return stop(whichBank(banks));

  const plans = likely.map((bank) => plan({ bank, ask: split(bank.whole, ref) ?? { ref } }, sent));
  if (plans.length === 1) return plans[0];
  // Two banks can have the same plain number, so there the person decides. A reference with letters is asked for at all of
  // them, unless the most used one needs more first: then a question is quicker.
  const found = /[a-z]/i.test(ref) && plans[0].found.length ? plans.flatMap((one) => one.found) : [];
  return { found, otherwise: whichBank(likely) };
}
