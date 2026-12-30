/** Does this receipt pay for this order? */
import { getBank } from "../banks";
import { imitatesReceipt, succeeded } from "../text/status";
import type { Receipt } from "../types";
import { parseBankDate } from "./date";
import { matchReceiver, plainAccount, plainName, type Payee } from "./receiver";

export type Problem =
  | "not_verified"
  | "status_not_final"
  | "wrong_amount"
  | "wrong_currency"
  | "wrong_receiver"
  | "receiver_not_shown"
  | "too_old"
  | "time_not_shown"
  | "date_in_future"
  | "date_unreadable"
  | "suspicious_note"
  | "not_the_payers_receipt"
  | "no_bank_reference";

export interface Order {
  /** Birr. */
  amount: number;
  /** When the order was made, in ms. */
  after: number;
  to: Payee[];
}

export interface Verdict {
  paid: boolean;
  problems: Problem[];
  /** One per bank transaction. Saved as UNIQUE, it stops a receipt from paying twice. */
  receiptId?: string;
}

const MINUTE = 60_000;
const ISO_WITH_ZONE = /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,9})?)?(?:Z|[+-]\d\d:\d\d)$/;

/** Whole cents, or null when it is not a positive amount with at most 2 decimals. */
export function toCents(amount: unknown): number | null {
  if (typeof amount !== "number" || !(amount > 0) || amount > 1e9) return null;
  const cents = Math.round(amount * 100);
  return Math.abs(amount * 100 - cents) < 1e-4 ? cents : null;
}

export function parseOrder(raw: unknown): Order | string {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "order must be an object: { amount, after, to }.";
  const { amount, after, to } = raw as Record<string, unknown>;
  if (toCents(amount) === null) return "order.amount must be a number in birr above 0, with at most 2 decimals.";
  const time = typeof after === "string" && ISO_WITH_ZONE.test(after) ? Date.parse(after) : NaN;
  if (Number.isNaN(time)) return "order.after must be the time the order was made, with its zone, such as 2026-12-30T09:00:00+03:00.";

  const payees = (Array.isArray(to) ? to : [to]) as (Partial<Payee> | null | undefined)[];
  if (payees.length < 1 || payees.length > 10) return "order.to must be 1 to 10 of your accounts: { name, account }.";
  for (const payee of payees) {
    if (typeof payee?.name !== "string" || payee.name.length > 120 || plainName(payee.name).length < 2) return "order.to needs name: the account holder's name as the bank prints it.";
    if (typeof payee.account !== "string" || !/^\d{6,24}$/.test(plainAccount(payee.account))) return "order.to needs account: your full account or phone number, as a string, not masked.";
  }
  return { amount: amount as number, after: time, to: payees as Payee[] };
}

/** Letter case, spaces and leading zeros do not make it another receipt, and neither does another folder of eBirr's site. */
export function receiptIdOf({ reference = "", bank }: Receipt): string | undefined {
  const ref = reference.replace(/\s/g, "").toUpperCase().replace(/^0+(?=\d+$)/, "");
  return /^[A-Z0-9][A-Z0-9._/-]{3,63}$/.test(ref) ? `${bank === "kaafi" ? "ebirr" : bank}:${ref}` : undefined;
}

export function checkPaid(receipt: Receipt, order: Order, now = Date.now()): Verdict {
  const receiver = matchReceiver(receipt.to, order.to);
  const at = parseBankDate(receipt.date, getBank(receipt.bank)?.dates);
  const receiptId = receiptIdOf(receipt);

  const problems = ([
    ["status_not_final", !!receipt.status && !succeeded(receipt.status)],
    ["wrong_amount", toCents(receipt.amount) !== toCents(order.amount)],
    ["wrong_currency", receipt.currency !== "ETB"],
    ["wrong_receiver", receiver === "other"],
    ["receiver_not_shown", receiver === "hidden"],
    ["date_unreadable", !at],
    ["too_old", !!at && at.end < order.after],
    ["time_not_shown", !!at && at.start < order.after && at.end >= order.after && at.end - at.start > MINUTE],
    ["date_in_future", !!at && at.start > now + 10 * MINUTE], // clocks differ a little
    ["suspicious_note", [receipt.note, receipt.from.name, receipt.to.name].some(imitatesReceipt)],
    ["not_the_payers_receipt", !!receipt.incoming], // one payment must not count twice, once with each copy
    ["no_bank_reference", !receiptId],
  ] satisfies [Problem, boolean][]).filter(([, wrong]) => wrong).map(([problem]) => problem);

  return { paid: !problems.length, problems, ...(receiptId && { receiptId }) };
}
