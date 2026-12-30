/** ZamZam Bank parser. */
import { BaseParser } from "./base";
import type { ParsedReceipt } from "../types";
import type { Checked } from "../input/check";
import { parseMoney } from "../text/money";

/** Host of the public receipt page (the only host whose links are read). */
export const ZAMZAM_RECEIPT_HOST = "receipt.zamzambank.com.et";
/** Host of the JSON endpoint chek fetches (allowlisted via banks.json). */
export const ZAMZAM_API_HOST = "receipt-backend.zamzambank.com.et";

/**
 * Basic credential from ZamZam's public receipt web app bundle
 * (receipt.zamzambank.com.et/assets/index-*.js, observed 2026-10-12): base64("zzbmob:zzb@12#2024").
 */
const ZAMZAM_BASIC_CREDENTIAL = Buffer.from("zzbmob:zzb@12#2024", "utf8").toString("base64");

/** A receipt id: digits only, at most 12 (8 observed). No ranges, no paths. */
const ZAMZAM_ID_RE = /^\d{1,12}$/;

/** Fields of the raw record that may be kept in `raw` (no account number, no names). */
const RAW_SAFE_KEYS = ["id", "reference", "amount", "vat", "dt", "drcr", "currency", "code", "trn_DESCRIPTION"] as const;

/** Validate a ZamZam receipt id. */
export function checkZamzamId(input: unknown): Checked<string> {
  if (typeof input !== "string") return { ok: false, message: "Receipt id must be text." };
  const id = input.trim();
  if (!id) return { ok: false, message: "Receipt id is required." };
  if (!ZAMZAM_ID_RE.test(id)) {
    return {
      ok: false,
      message: "A ZamZam receipt id is the number at the end of the receipt link (digits only). Paste the full receipt.zamzambank.com.et link or just that number.",
    };
  }
  // ZamZam's ids are integers: "012345678" is record 12345678.
  return { ok: true, value: id.replace(/^0+(?=\d)/, "") };
}

/** A non-blank string field; the literal "NULL" (and "null") counts as missing. */
function text(v: unknown): string | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  if (!s || s.toUpperCase() === "NULL") return undefined;
  return s;
}

/**
 * Mask an account number: the first digit and the last 4 stay, every other character becomes "*"
 * (0012345670101 → 0********0101).
 */
export function maskAccount(v: unknown): string | undefined {
  const s = text(v)?.replace(/\s+/g, "");
  if (!s) return undefined;
  if (s.length <= 5) return "*".repeat(s.length);
  return `${s[0]}${"*".repeat(s.length - 5)}${s.slice(-4)}`;
}

/** "2026-08-26 00:00:00" → "2026-08-26". Anything else is returned as ZamZam wrote it. */
function dateOnly(v: unknown): string | undefined {
  const s = text(v);
  if (!s) return undefined;
  const m = /^(\d{4}-\d{2}-\d{2})(?:[ T]00:00(?::00(?:\.0+)?)?)?$/.exec(s);
  return m ? m[1] : s;
}

/** Redacted copy of the record for `raw`: no names, no account number. */
function safeRaw(row: Record<string, unknown>): string {
  const out: Record<string, unknown> = {};
  for (const k of RAW_SAFE_KEYS) if (k in row) out[k] = row[k];
  if ("acc_NUM" in row) out.acc_NUM = maskAccount(row.acc_NUM) ?? null;
  return JSON.stringify(out).slice(0, 1000);
}

export class ZamZamParser extends BaseParser {
  readonly bankId = "zamzam";
  readonly bankName = "ZamZam Bank";
  readonly responseType = "json" as const;
  // Looked up by the numeric receipt id from the link; the record carries
  // ZamZam's transaction reference instead. The parser checks that the
  // record's own id equals the id requested (ZamZamParser.parseRecord).
  readonly referenceIsOpaqueToken = true;

  normalizeReference(ref: string): Checked<string> {
    return checkZamzamId(ref);
  }

  buildUrl(ref: string): string {
    const id = checkZamzamId(ref);
    if (!id.ok) throw new Error(id.message);
    return `https://${ZAMZAM_API_HOST}/api/v1/invoice/${id.value}`;
  }

  /** The public receipt page for an id (what `sourceUrl` points at). */
  static receiptPageUrl(id: string): string {
    return `https://${ZAMZAM_RECEIPT_HOST}/receipt/${encodeURIComponent(id)}`;
  }

  protected requestHeaders(): Record<string, string> {
    return { Accept: "application/json", Authorization: `Basic ${ZAMZAM_BASIC_CREDENTIAL}` };
  }

  /**
   * Read one record. `requestedId`, when given, must equal the record's own `id`: the record is looked
   * up by that id, so a different id means the answer is not for this receipt.
   */
  static parseRecord(data: string | Buffer, requestedId?: string): { parsed: ParsedReceipt; notFound: boolean } {
    const body = (typeof data === "string" ? data : data.toString("utf8")).trim();
    let row: unknown;
    try {
      row = JSON.parse(body);
    } catch {
      return { parsed: { verified: false }, notFound: false };
    }
    // Unknown id: HTTP 200 with the body `null`.
    if (row === null) return { parsed: { verified: false }, notFound: true };
    if (!row || typeof row !== "object" || Array.isArray(row)) return { parsed: { verified: false }, notFound: false };
    const r = row as Record<string, unknown>;

    const recordId = text(r.id);
    if (!recordId || (requestedId !== undefined && recordId !== requestedId.trim())) {
      return { parsed: { verified: false, raw: safeRaw(r) }, notFound: false };
    }

    const holder = { name: text(r.name), account: maskAccount(r.acc_NUM) };
    const other = text(r.other_NAME);
    const side = text(r.drcr)?.toUpperCase();
    const sender = side === "D" ? holder : side === "C" ? { name: other, account: undefined } : undefined;
    const receiver = side === "C" ? holder : side === "D" ? { name: other, account: undefined } : undefined;

    const parsed: ParsedReceipt = {
      verified: true,
      senderName: sender?.name,
      senderAccount: sender?.account,
      receiverName: receiver?.name,
      receiverAccount: receiver?.account,
      amount: parseMoney(text(r.amount)),
      currency: text(r.currency) ?? "ETB",
      date: dateOnly(r.dt),
      reference: text(r.reference),
      transactionType: text(r.trn_DESCRIPTION),
      raw: safeRaw(r),
    };
    // Drop the keys ZamZam did not fill, so no empty fields reach the API or the UI.
    for (const k of Object.keys(parsed) as (keyof ParsedReceipt)[]) {
      if (parsed[k] === undefined) delete parsed[k];
    }
    return { parsed, notFound: false };
  }

  parse(data: string | Buffer, _contentType: string): ParsedReceipt {
    return ZamZamParser.parseRecord(data).parsed;
  }
}
