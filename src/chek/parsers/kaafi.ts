/**
 * KAAFI Microfinance parser, and the reader for eBirr's bilingual receipt page that KAAFI's receipts
 * use.
 */
import { BaseParser } from "./base";
import type { ParsedReceipt } from "../types";
import { removeScriptsAndStyles, TAG_RE } from "../text/html";
import { parseMoney } from "../text/money";
import { parseEbirrReference, buildEbirrUrl, type Checked } from "../input/check";
import { maskCbeBirrNumber, maskPhonesIn } from "./cbebirr";

export const KAAFI_TENANT = "kaafimf";
const MAX_LINES = 400;
const MAX_VALUE = 200;

/** True for eBirr's bilingual receipt page (KAAFI's layout). */
export function isBilingualEbirrReceipt(html: string): boolean {
  return /Transaction information/i.test(html) && /Sender Info/i.test(html) && /Receiver Info/i.test(html);
}

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, " ")
    .replace(/&#43;/g, "+")
    .replace(/&#(\d{1,6});/g, (_, d) => {
      const n = Number(d);
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    })
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/** One line per table cell (and per div/br), whitespace collapsed, empty cells dropped. */
export function ebirrCells(html: string): string[] {
  const CUT = "\u0001";
  const text = removeScriptsAndStyles(html)
    .replace(/<\/(?:td|th|tr|div|p|h\d)\s*>/gi, CUT)
    .replace(/<br\s*\/?>/gi, CUT)
    .replace(TAG_RE, " ");
  const out: string[] = [];
  for (const raw of text.split(CUT)) {
    const s = decodeEntities(raw).replace(/\s+/g, " ").trim();
    if (s) out.push(s.slice(0, MAX_VALUE));
    if (out.length >= MAX_LINES) break;
  }
  return out;
}

/** Labels read from the cell after them, matched on the English part. */
const NEXT_CELL_LABELS: Record<string, RegExp> = {
  date: /^DATE:$/i,
  receiptNo: /^RECEIPT NO:$/i,
  amount: /^AMOUNT:$/i,
  senderName: /Sender Name$/i,
  senderWallet: /Sender Ebirr no\.?$/i,
  senderType: /Sender Type$/i,
  receiverName: /Receiver name$/i,
  receiverAccount: /Receiver Account\/Mobile$/i,
  status: /transaction status$/i,
  discount: /Discount Amount$/i,
  charges: /\/\s*CHARGES$/i,
  disaster: /Disaster Management Charge$/i,
  vat: /\/VAT$/i,
  total: /Total Amount Paid$/i,
  words: /Total Amount in word$/i,
  mode: /Payment Mode$/i,
  reason: /Payment Reason$/i,
  channel: /Payment channel$/i,
};

type FieldName = keyof typeof NEXT_CELL_LABELS;

/** Is this cell itself a label (so it can't be a value)? */
function isLabel(cell: string): boolean {
  return Object.values(NEXT_CELL_LABELS).some((re) => re.test(cell)) || /\/(Receipt No\.|Payment date|Settled Amount)$/i.test(cell);
}

export function ebirrBilingualFields(html: string): Partial<Record<FieldName, string>> & { settled?: string } {
  const cells = ebirrCells(html);
  const out: Partial<Record<FieldName, string>> & { settled?: string } = {};
  for (let i = 0; i < cells.length; i++) {
    for (const [name, re] of Object.entries(NEXT_CELL_LABELS) as [FieldName, RegExp][]) {
      if (out[name] !== undefined || !re.test(cells[i])) continue;
      const next = cells[i + 1];
      if (next !== undefined && !isLabel(next)) out[name] = next;
      break;
    }
    // Transaction details: three header cells, then Receipt No., date, Settled Amount.
    if (out.settled === undefined && /Settled Amount$/i.test(cells[i])) {
      const v = cells[i + 3];
      if (v !== undefined && !isLabel(v)) out.settled = v;
    }
  }
  return out;
}

/** A money cell ("ETB 0.0", "100", "ETB 5.023"); undefined when there is no number. */
function amountOf(v: string | undefined): number | undefined {
  return v ? parseMoney(v.replace(/ETB/gi, "")) : undefined;
}

/**
 * Read eBirr's bilingual receipt page. `issuer`, when given, must appear in the page's issuer block
 * (KAAFI.
 */
export function parseEbirrBilingual(html: string, issuer?: RegExp): ParsedReceipt {
  if (!html || typeof html !== "string") return { verified: false };
  if (html.includes("Not Found Page")) return { verified: false };
  if (!isBilingualEbirrReceipt(html)) return { verified: false };
  const head = html.slice(0, Math.max(0, html.search(/Transaction information/i)));
  if (issuer && !issuer.test(head)) return { verified: false };

  const f = ebirrBilingualFields(html);
  const amount = amountOf(f.amount) ?? amountOf(f.settled);
  const reference = f.receiptNo?.replace(/\s+/g, "") || undefined;
  const senderName = f.senderName;
  const receiverName = f.receiverName;
  const parsed: ParsedReceipt = {
    verified: !!((senderName || receiverName) && amount !== undefined && amount > 0 && reference),
    senderName,
    senderAccount: maskCbeBirrNumber(f.senderWallet),
    receiverName,
    receiverAccount: maskCbeBirrNumber(f.receiverAccount),
    amount,
    currency: "ETB",
    date: f.date,
    reference,
    reason: maskPhonesIn(f.reason),
    transactionStatus: f.status,
    settledAmount: amountOf(f.settled),
    discountAmount: amountOf(f.discount),
    serviceFee: amountOf(f.charges),
    serviceFeeVat: amountOf(f.vat),
    totalPaid: amountOf(f.total),
    amountInWords: f.words,
    paymentMode: f.mode,
    paymentChannel: f.channel,
  };
  for (const k of Object.keys(parsed) as (keyof ParsedReceipt)[]) {
    if (parsed[k] === undefined) delete parsed[k];
  }
  return parsed;
}

/** Accept "kaafimf/{token}", a bare token, or a receipt.ebirr.com/kaafimf/ link; any other tenant is refused. */
function parseKaafiReference(ref: string): Checked<{ tenant: string; token: string }> {
  const parsed = parseEbirrReference(ref, KAAFI_TENANT);
  if (!parsed.ok) return parsed;
  if (parsed.value.tenant !== KAAFI_TENANT) {
    return { ok: false, message: "That eBirr receipt was not issued by KAAFI Microfinance." };
  }
  return parsed;
}

export class KaafiParser extends BaseParser {
  readonly bankId = "kaafi";
  readonly bankName = "KAAFI Microfinance";
  readonly responseType = "html" as const;
  // Looked up by the eBirr token in the link, which the page never prints.
  readonly referenceIsOpaqueToken = true;

  normalizeReference(ref: string): Checked<string> {
    const parsed = parseKaafiReference(ref);
    if (!parsed.ok) return parsed;
    return { ok: true, value: `${parsed.value.tenant}/${parsed.value.token}` };
  }

  buildUrl(ref: string): string {
    // Always rebuilt on the fixed eBirr host under the kaafimf tenant.
    const parsed = parseKaafiReference(ref);
    if (!parsed.ok) throw new Error(parsed.message);
    return buildEbirrUrl(parsed.value.tenant, parsed.value.token);
  }

  parse(data: string | Buffer, _contentType: string): ParsedReceipt {
    const html = data.toString();
    const parsed = parseEbirrBilingual(html, /Kaafi+\s*Micro\s*Finance/i);
    if (parsed.verified) parsed.bankAccountName = "KAAFI Microfinance";
    return parsed;
  }
}
