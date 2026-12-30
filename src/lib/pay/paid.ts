/**
 * Does this receipt pay for this order?
 *
 * A real receipt can still be for another amount, to another person or from
 * last month. Send `order` to /api/verify and the answer is one boolean,
 * `paid`. Every check fails closed: what cannot be read is a problem.
 *
 * chek stores nothing, so it cannot know that a receipt was already used. The
 * caller saves `receiptId` with a UNIQUE constraint.
 */
import type { Receipt } from "../core/types";
import { classifyStatus } from "../core/status";
import { looksLikeReceiptLabel } from "../core/ambiguity";
import { canonicalBankCode } from "../bank-ids";
import { getBank } from "../manifest/loader";
import { parseBankDate } from "./date";
import { matchReceiver, normalizeAccount, normalizeName, type ExpectedReceiver } from "./receiver";

export type Problem =
  | "not_verified"
  | "status_not_final"
  | "wrong_amount"
  | "wrong_currency"
  | "wrong_receiver"
  | "receiver_not_shown"
  | "date_unreadable"
  | "too_old"
  | "date_in_future"
  | "suspicious_note"
  | "no_bank_reference";

export interface Order {
  /** ETB. */
  amount: number;
  /** Unix ms: when the order was created. */
  after: number;
  to: ExpectedReceiver[];
}

export interface PaidResult {
  paid: boolean;
  problems: Problem[];
  /** One id per bank transaction. Save it as UNIQUE to stop reuse. */
  receiptId?: string;
  /** This bank's reader has not been confirmed with enough real receipts. */
  beta?: true;
}

const CLOCK_SKEW_MS = 10 * 60_000;
const ISO_WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/;

/** ETB to whole cents, or null when it is not a positive amount with at most 2 decimals. */
export function toCents(n: unknown): number | null {
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0 || n > 1_000_000_000) return null;
  const cents = Math.round(n * 100);
  return Math.abs(n * 100 - cents) < 1e-4 ? cents : null;
}

/** The parsed order, or the message to answer 400 with. */
export function parseOrder(raw: unknown): Order | string {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "order must be an object: { amount, after, to }.";
  const o = raw as Record<string, unknown>;
  if (toCents(o.amount) === null) return "order.amount must be a number in ETB above 0 with at most 2 decimals.";
  const after = typeof o.after === "string" && ISO_WITH_ZONE.test(o.after) ? Date.parse(o.after) : NaN;
  if (Number.isNaN(after)) return "order.after must be the time the order was created, such as 2026-12-30T09:00:00+03:00.";

  const list = Array.isArray(o.to) ? o.to : [o.to];
  if (list.length < 1 || list.length > 10) return "order.to must be 1 to 10 of your accounts: { name, account }.";
  const to: ExpectedReceiver[] = [];
  for (const item of list) {
    const { name, account } = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    if (typeof name !== "string" || name.length > 120 || normalizeName(name).length < 2) {
      return "order.to needs name: the account holder's name as the bank prints it.";
    }
    if (typeof account !== "string" || !/^\d{6,24}$/.test(normalizeAccount(account))) {
      return "order.to needs account: your full account or phone number, as a string, not masked.";
    }
    to.push({ name, account });
  }
  return { amount: o.amount as number, after, to };
}

/**
 * The same receipt can be reached through two bank ids (cbe and cbe-new, kaafi
 * and ebirr), so ids are named after the issuer, and letter case and leading
 * zeros are ignored. Null when the bank printed no reference of its own.
 */
export function receiptIdOf(r: Receipt): string | null {
  const ref = r.bankReference?.replace(/\s+/g, "").toUpperCase().replace(/^0+(?=\d+$)/, "");
  if (!ref || !/^[A-Z0-9][A-Z0-9._/-]{3,63}$/.test(ref)) return null;
  let issuer = canonicalBankCode(r.bankCode);
  if (issuer === "kaafi") issuer = "ebirr-kaafimf";
  const tenant = /^https:\/\/receipt\.ebirr\.com\/([a-z0-9]+)\//i.exec(r.sourceUrl);
  if (tenant) issuer = `ebirr-${tenant[1].toLowerCase()}`;
  return `${issuer}:${ref}`;
}

export function checkPaid(receipt: Receipt, order: Order, now: number = Date.now()): PaidResult {
  const problems: Problem[] = [];
  const bad = (when: boolean, p: Problem) => { if (when) problems.push(p); };

  bad(receipt.verified !== true || !!receipt.decodedOnly, "not_verified");
  // /api/verify refuses known failure words. Money needs a known success word.
  bad(!!receipt.transactionStatus && classifyStatus(receipt.transactionStatus) !== "success", "status_not_final");
  const cents = toCents(receipt.amount);
  bad(cents === null || cents !== toCents(order.amount), "wrong_amount");
  bad((receipt.currency ?? "").trim().toUpperCase() !== "ETB", "wrong_currency");

  const match = matchReceiver(receipt, order.to);
  bad(match === "none", "wrong_receiver");
  bad(match === "not-shown", "receiver_not_shown");

  const at = parseBankDate(receipt.date, canonicalBankCode(receipt.bankCode));
  bad(!at, "date_unreadable");
  bad(!!at && at.end < order.after, "too_old");
  bad(!!at && at.start > now + CLOCK_SKEW_MS, "date_in_future");

  bad([receipt.reason, receipt.senderName, receipt.receiverName].some(looksLikeReceiptLabel), "suspicious_note");
  const receiptId = receiptIdOf(receipt);
  bad(!receiptId, "no_bank_reference");

  return {
    paid: problems.length === 0,
    problems,
    ...(receiptId ? { receiptId } : {}),
    ...(getBank(receipt.bankCode)?.beta ? { beta: true as const } : {}),
  };
}
