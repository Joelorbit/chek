/** Amhara Bank parser. */
import { BaseParser } from "./base";
import type { ParsedReceipt } from "../types";
import { err } from "../types";
import type { Checked } from "../input/check";
import { parseMoney } from "../text/money";
import { AMHARA_REF_RE } from "../input/qr/amhara";

export { AMHARA_REF_RE };

/** Host of the JSON endpoint chek fetches (allowlisted via banks.json). */
export const AMHARA_API_HOST = "transaction.amharabank.com.et";
/** Host of the public receipt page (what `sourceUrl` points at). */
export const AMHARA_RECEIPT_HOST = "receipt.amharabank.com.et";
/** Both hosts a share link (?trx=) has been seen on. */
export const AMHARA_LINK_HOSTS: readonly string[] = [AMHARA_RECEIPT_HOST, AMHARA_API_HOST];

/** The only record status seen on a real receipt. */
const COMPLETED_STATUS = "MAT";

/** Fields of the raw record kept in `raw` (no names, no accounts, no address). */
const RAW_SAFE_KEYS = [
  "transactionReference",
  "amount",
  "totalAmount",
  "netChargeAmount",
  "drChargeAmount",
  "taxAmount",
  "currencyId",
  "bookingDate",
  "dateTime",
  "transactionDesc",
  "status",
  "otherBankBic",
] as const;

const MAX_VALUE = 120;

const AMHARA_REF_HELP =
  "An Amhara Bank reference is the FT reference on the receipt: FT, 5 digits, then 5 letters and digits (12 characters, e.g. FT26250AB1CD). Paste the receipt link (receipt.amharabank.com.et/?trx=...) or scan the receipt QR.";

/** Validate an Amhara FT reference. Lowercase, spaces and dashes are accepted and sent compact in capitals. */
export function checkAmharaReference(input: unknown): Checked<string> {
  if (typeof input !== "string") return { ok: false, message: "Reference must be text." };
  const ref = input.replace(/[\s-]+/g, "").toUpperCase();
  if (!ref) return { ok: false, message: "Reference is required." };
  if (!AMHARA_REF_RE.test(ref)) return { ok: false, message: AMHARA_REF_HELP };
  return { ok: true, value: ref };
}

/** A non-blank string field (numbers become strings); "null" counts as missing. */
function text(v: unknown): string | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (typeof v !== "string") return undefined;
  const s = v.replace(/\s+/g, " ").trim();
  if (!s || s.toLowerCase() === "null") return undefined;
  return s.slice(0, MAX_VALUE);
}

/** Amhara's own IPS settlement side ("A2A Transfer - ETH Outgoing"), never a party. */
function isSettlementName(name: string | undefined): boolean {
  return Boolean(name && /^A2A\s+Transfer\b/i.test(name));
}

/** A party name: the field's text, unless it is Amhara's settlement account. */
function partyName(...candidates: unknown[]): string | undefined {
  for (const c of candidates) {
    const t = text(c);
    if (t && !isSettlementName(t)) return t;
  }
  return undefined;
}

/**
 * An account as it may be shown: first character and last 4. The record carries every account in full,
 * so this runs on every one of them.
 */
export function maskAmharaAccount(v: unknown): string | undefined {
  const s = typeof v === "string" ? v.replace(/\s+/g, "") : typeof v === "number" ? String(v) : "";
  if (!s || s.toLowerCase() === "null") return undefined;
  if (/^[A-Z]{3}\d+$/i.test(s)) return undefined;
  if (s.length <= 5) return "*".repeat(s.length);
  return `${s[0]}${"*".repeat(s.length - 5)}${s.slice(-4)}`;
}

/** The first account that is a real (non-settlement) account, masked. */
function partyAccount(...candidates: unknown[]): string | undefined {
  for (const c of candidates) {
    const m = maskAmharaAccount(c);
    if (m) return m;
  }
  return undefined;
}

/** "ETB1,286.00" / "1250.00" → number; undefined when there is no amount. */
function money(v: unknown): number | undefined {
  const t = text(v);
  if (!t) return undefined;
  const n = parseMoney(t.replace(/^ETB\s*/i, ""));
  return n !== undefined && Number.isFinite(n) ? n : undefined;
}

function validDate(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1) return false;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d <= last;
}

/** "2609060908" (YYMMDDHHMM) → "2026-09-06 09:08"; else "20260907" (bookingDate) → "2026-09-07". */
export function amharaDate(dateTime: unknown, bookingDate: unknown): string | undefined {
  const dt = typeof dateTime === "string" ? dateTime.trim() : "";
  const m = /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(dt);
  if (m) {
    const [y, mo, d, h, mi] = [2000 + Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])];
    if (validDate(y, mo, d) && h < 24 && mi < 60) return `${y}-${m[2]}-${m[3]} ${m[4]}:${m[5]}`;
  }
  const bd = typeof bookingDate === "string" ? bookingDate.trim() : "";
  const b = /^(\d{4})(\d{2})(\d{2})$/.exec(bd);
  if (b && validDate(Number(b[1]), Number(b[2]), Number(b[3]))) return `${b[1]}-${b[2]}-${b[3]}`;
  return undefined;
}

/** Redacted copy of the record for `raw`: amounts, dates, codes; no names or accounts. */
function safeRaw(row: Record<string, unknown>): string {
  const out: Record<string, unknown> = {};
  for (const k of RAW_SAFE_KEYS) if (k in row) out[k] = row[k];
  return JSON.stringify(out).slice(0, 1000);
}

/** Why a record was not confirmed: Amhara has none, another ref came back, a non-final status, or unreadable. */
export type AmharaMiss = "notFound" | "unconfirmed" | "reference" | "status" | "unreadable" | undefined;

/** Amhara's error envelope ({"status":false,"message":…}), or null when the body is not one. */
export function amharaErrorEnvelope(body: string | Buffer): { message?: string } | null {
  const s = (typeof body === "string" ? body : body.toString("utf8")).trim();
  if (!s.startsWith("{") || s.length > 2000) return null;
  try {
    const d = JSON.parse(s) as unknown;
    if (!d || typeof d !== "object" || Array.isArray(d)) return null;
    const o = d as Record<string, unknown>;
    if (o.status !== false) return null;
    return { message: typeof o.message === "string" ? o.message.slice(0, 120) : undefined };
  } catch {
    return null;
  }
}

export const AMHARA_NOT_FOUND =
  "Amhara Bank has no receipt for this reference. Check the FT reference, or paste the receipt link or scan the receipt QR.";

/** Amhara answered with an error that does not say whether the receipt exists. Never "fake". */
export const AMHARA_UNCONFIRMED =
  "Amhara Bank could not look up this receipt, so it is not confirmed. That can happen with a real receipt while the bank's service has trouble. Check the FT reference and try again later.";

/** The one Amhara error that is about the reference itself, not about Amhara's service. */
export function amharaRefusesReference(message: string | undefined): boolean {
  return /^invalid input\.?$/i.test((message ?? "").trim());
}

export class AmharaParser extends BaseParser {
  readonly bankId = "amhara";
  readonly bankName = "Amhara Bank";
  readonly responseType = "json" as const;
  // Looked up by the FT reference itself; the record echoes it
  // (transactionReference), so the gate's reference check applies, and
  // parseRecord checks it too.
  readonly referenceIsOpaqueToken = false;
  protected readonly notFoundMessage = AMHARA_NOT_FOUND;

  normalizeReference(ref: string): Checked<string> {
    return checkAmharaReference(ref);
  }

  buildUrl(ref: string): string {
    const r = checkAmharaReference(ref);
    if (!r.ok) throw new Error(r.message);
    return `https://${AMHARA_API_HOST}/${encodeURIComponent(r.value)}`;
  }

  /** The public receipt page for a reference (what `sourceUrl` points at). */
  static receiptPageUrl(ref: string): string {
    return `https://${AMHARA_RECEIPT_HOST}/?trx=${encodeURIComponent(ref)}`;
  }

  protected requestHeaders(): Record<string, string> {
    return { Accept: "application/json" };
  }

  /**
   * Amhara puts every failure in one JSON envelope (HTTP 400 or 500). Only "Invalid input." is about
   * the reference: that is not found.
   */
  protected toAttempt(resp: { status: number; body: Buffer; contentType: string }, notFoundMessage?: string) {
    const envelope = resp.status === 500 || resp.status === 400 ? amharaErrorEnvelope(resp.body) : null;
    if (envelope) {
      const refused = amharaRefusesReference(envelope.message);
      return {
        result: err({
          kind: "EXTRACTION_ERROR" as const,
          bank: this.bankName,
          message: refused ? AMHARA_NOT_FOUND : AMHARA_UNCONFIRMED,
          code: refused ? ("notFound" as const) : ("unconfirmed" as const),
        }),
        retryable: false,
      };
    }
    return super.toAttempt(resp, notFoundMessage);
  }

  /**
   * Read one answer. `requested`, when given, must equal the record's transactionReference (case and
   * spaces ignored).
   */
  static parseRecord(data: string | Buffer, requested?: string): { parsed: ParsedReceipt; miss: AmharaMiss; detail?: string } {
    const body = (typeof data === "string" ? data : data.toString("utf8")).trim();
    let doc: unknown;
    try {
      doc = JSON.parse(body);
    } catch {
      return { parsed: { verified: false }, miss: "unreadable" };
    }
    if (!doc || typeof doc !== "object" || Array.isArray(doc)) return { parsed: { verified: false }, miss: "unreadable" };
    const d = doc as Record<string, unknown>;
    if (d.status === false) {
      return { parsed: { verified: false }, miss: amharaRefusesReference(text(d.message)) ? "notFound" : "unconfirmed" };
    }
    if (d.status !== true) return { parsed: { verified: false }, miss: "unreadable" };
    const row = d.data;
    if (!row || typeof row !== "object" || Array.isArray(row)) return { parsed: { verified: false }, miss: "unreadable" };
    const r = row as Record<string, unknown>;

    const reference = text(r.transactionReference)?.replace(/\s+/g, "").toUpperCase();
    if (requested !== undefined) {
      const want = requested.replace(/\s+/g, "").toUpperCase();
      if (!reference || reference !== want) {
        return { parsed: { verified: false, ...(reference ? { reference } : {}) }, miss: "reference" };
      }
    }

    const status = text(r.status);
    if (!status || status.toUpperCase() !== COMPLETED_STATUS) {
      return { parsed: { verified: false, reference }, miss: "status", detail: status ?? "no status" };
    }

    const desc = text(r.transactionDesc);
    const outgoing = /\boutgoing\b/i.test(desc ?? "");
    const incoming = /\bincoming\b/i.test(desc ?? "");

    // Payer: the IPS sender field first (incoming), else the debited account holder.
    const senderName = partyName(r.sendorName, r.debitorName);
    const senderAccount = partyAccount(r.sendorAccount, r.debitAccount);
    // Payee: the IPS receiver field first (outgoing), else the credited account holder.
    const receiverName = partyName(r.receiverName, r.creditorName);
    const receiverAccount = partyAccount(r.reveiverAccount, r.receiverAccount, r.creditAccountId);

    const amount = money(r.amount);
    const parsed: ParsedReceipt = {
      verified: !!(amount !== undefined && amount > 0 && reference && (senderName || receiverName || senderAccount || receiverAccount)),
      senderName,
      senderAccount,
      receiverName,
      receiverAccount,
      amount,
      currency: text(r.currencyId) ?? "ETB",
      date: amharaDate(r.dateTime, r.bookingDate),
      reference,
      transactionType: desc,
      branch: text(r.branchName),
      serviceFee: money(r.netChargeAmount),
      serviceFeeVat: money(r.taxAmount),
      totalPaid: outgoing || !incoming ? money(r.totalAmount) : undefined,
      raw: safeRaw(r),
    };
    for (const k of Object.keys(parsed) as (keyof ParsedReceipt)[]) {
      if (parsed[k] === undefined) delete parsed[k];
    }
    return { parsed, miss: parsed.verified ? undefined : "unreadable" };
  }

  parse(data: string | Buffer, _contentType: string): ParsedReceipt {
    return AmharaParser.parseRecord(data).parsed;
  }
}
