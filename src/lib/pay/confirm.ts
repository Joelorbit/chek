/**
 * Does this receipt pay for this order?
 *
 * /api/verify answers "is this receipt real". A real receipt can still be for
 * another amount, to another person, from last month, or already used, so that
 * answer alone must never release goods. This module checks the rest. Every
 * check fails closed: what cannot be read is a reason to refuse.
 */
import type { Receipt } from "../core/types";
import { classifyStatus } from "../core/status";
import { looksLikeReceiptLabel } from "../core/ambiguity";
import { canonicalBankCode } from "../bank-ids";
import { getBank } from "../manifest/loader";
import { parseBankDate, type PaidAt } from "./date";
import { matchReceiver, normalizeAccount, normalizeName, type ExpectedReceiver, type ReceiverMatch } from "./receiver";
import type { ClaimStore } from "./claims";

export type RefusalReason =
  | "not_verified"
  | "beta_bank"
  | "status_not_final"
  | "amount_mismatch"
  | "currency_mismatch"
  | "receiver_mismatch"
  | "receiver_not_shown"
  | "date_unreadable"
  | "paid_too_early"
  | "date_in_future"
  | "suspicious_note"
  | "no_bank_reference"
  | "already_used";

export interface PaymentExpectation {
  orderId: string;
  /** ETB. */
  amount: number;
  receivers: ExpectedReceiver[];
  /** Unix ms. Payments made before this do not count (use the order's creation time). */
  paidAfter: number;
}

export interface ConfirmResult {
  accepted: boolean;
  reasons: RefusalReason[];
  receiptId?: string;
  /** True when this same order had already been confirmed with this receipt (a retry). */
  alreadyConfirmed: boolean;
  receiverMatch: ReceiverMatch;
  paidAt?: { from: string; to: string; precision: PaidAt["precision"] };
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; field: string; message: string };

const CLOCK_SKEW_MS = 10 * 60_000;
const MAX_AMOUNT = 1_000_000_000;

/** ETB to whole cents, or null when it is not a positive amount with at most 2 decimals. */
export function toCents(n: unknown): number | null {
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0 || n > MAX_AMOUNT) return null;
  const cents = Math.round(n * 100);
  return Math.abs(n * 100 - cents) < 1e-4 ? cents : null;
}

export function parseExpectation(body: Record<string, unknown>): Parsed<PaymentExpectation> {
  const bad = (field: string, message: string) => ({ ok: false as const, field, message });

  const orderId = body.orderId;
  if (typeof orderId !== "string" || !/^[\x21-\x7e]{1,128}$/.test(orderId)) {
    return bad("orderId", "orderId is required: 1 to 128 printable characters, no spaces.");
  }
  if (toCents(body.amount) === null) {
    return bad("amount", "amount is required: a number in ETB above 0 with at most 2 decimals.");
  }
  if (typeof body.paidAfter !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(body.paidAfter)) {
    return bad("paidAfter", "paidAfter is required: an ISO 8601 time with an offset, such as 2026-12-30T09:00:00+03:00. Use the time the order was created.");
  }
  const paidAfter = Date.parse(body.paidAfter);
  if (Number.isNaN(paidAfter)) return bad("paidAfter", "paidAfter is not a valid time.");

  const list = body.receivers;
  if (!Array.isArray(list) || list.length < 1 || list.length > 10) {
    return bad("receivers", "receivers is required: 1 to 10 of { name, account }.");
  }
  const receivers: ExpectedReceiver[] = [];
  for (const raw of list) {
    const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    if (typeof r.name !== "string" || r.name.length > 120 || normalizeName(r.name).length < 2) {
      return bad("receivers", "Each receiver needs the account holder's name as the bank prints it.");
    }
    if (typeof r.account !== "string" || !/^\d{6,24}$/.test(normalizeAccount(r.account))) {
      return bad("receivers", "Each receiver needs the full account or phone number (6 to 24 digits, not masked).");
    }
    receivers.push({ name: r.name, account: r.account });
  }
  return { ok: true, value: { orderId, amount: body.amount as number, receivers, paidAfter } };
}

/**
 * One id per bank transaction, however it was looked up. The same receipt can
 * be reached through two bank ids (cbe and cbe-new, kaafi and ebirr), so ids
 * are named after the issuer, and letter case and leading zeros are ignored.
 * Null when the bank printed no reference of its own.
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

/** Beta parsers have not been confirmed with enough real receipts; each must be switched on by name. */
export function betaAllowed(bankCode: string, env: Record<string, string | undefined> = process.env): boolean {
  if (!getBank(bankCode)?.beta) return true;
  return (env.CHEK_CONFIRM_BETA_BANKS ?? "").split(",").some((b) => b.trim().toLowerCase() === bankCode);
}

/** Judge a bank-confirmed receipt against an order. `owner` is unique per project and order. */
export async function confirmPayment(
  receipt: Receipt,
  want: PaymentExpectation,
  owner: string,
  claims: ClaimStore,
  now: number = Date.now(),
): Promise<ConfirmResult> {
  const reasons: RefusalReason[] = [];
  const add = (r: RefusalReason) => reasons.push(r);

  if (receipt.verified !== true || receipt.decodedOnly) add("not_verified");
  if (!betaAllowed(receipt.bankCode)) add("beta_bank");
  // /api/verify only refuses known failure words. Money needs a known success word.
  if (receipt.transactionStatus && classifyStatus(receipt.transactionStatus) !== "success") add("status_not_final");

  const cents = toCents(receipt.amount);
  if (cents === null || cents !== toCents(want.amount)) add("amount_mismatch");
  if ((receipt.currency ?? "").trim().toUpperCase() !== "ETB") add("currency_mismatch");

  const receiverMatch = matchReceiver(receipt, want.receivers);
  if (receiverMatch === "none") add("receiver_mismatch");
  if (receiverMatch === "not-shown") add("receiver_not_shown");

  const paid = parseBankDate(receipt.date, canonicalBankCode(receipt.bankCode));
  if (!paid) add("date_unreadable");
  else {
    if (paid.end < want.paidAfter) add("paid_too_early");
    if (paid.start > now + CLOCK_SKEW_MS) add("date_in_future");
  }

  if ([receipt.reason, receipt.senderName, receipt.receiverName].some(looksLikeReceiptLabel)) add("suspicious_note");

  const receiptId = receiptIdOf(receipt);
  if (!receiptId) add("no_bank_reference");

  // The receipt is only marked used once everything else holds, so a refused
  // attempt never burns a customer's real receipt.
  let alreadyConfirmed = false;
  if (reasons.length === 0 && receiptId) {
    const claim = await claims.claim(receiptId, owner);
    if (claim === "used") add("already_used");
    alreadyConfirmed = claim === "same-order";
  }

  return {
    accepted: reasons.length === 0,
    reasons,
    ...(receiptId ? { receiptId } : {}),
    alreadyConfirmed,
    receiverMatch,
    ...(paid ? { paidAt: { from: new Date(paid.start).toISOString(), to: new Date(paid.end).toISOString(), precision: paid.precision } } : {}),
  };
}
