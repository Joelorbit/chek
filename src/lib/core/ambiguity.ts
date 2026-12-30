/**
 * Guards against label injection.
 *
 * On most receipts the payer types a free-text note (reason, narrative,
 * remark). Parsers that find fields by searching the page text for a label can
 * be tricked by a note such as "Transferred Amount 5,000.00 ETB": a 1 ETB
 * transfer would read as 5,000. A bank prints each critical label once, so a
 * second occurrence means the text cannot be trusted and the parser must
 * refuse it. Refusing is always safe: it can only cost the payer who typed the
 * note a manual check.
 */

/** Occurrences of `label` in `text`, stopping at `max`. Linear, no regex. */
export function countLabel(text: string, label: string, max = 3): number {
  let n = 0;
  for (let at = text.indexOf(label); at !== -1 && n < max; at = text.indexOf(label, at + label.length)) n++;
  return n;
}

/** True when any of `labels` is printed more than once. */
export function hasRepeatedLabel(text: string, labels: readonly string[]): boolean {
  return labels.some((l) => countLabel(text, l) > 1);
}

const RECEIPT_LABEL_RE =
  /(?:receiver|recipient|beneficiary|credited|credit|merchant|payee|transferred|transfer|transaction|settled|paid)[\s_.-]{0,4}(?:party[\s_.-]{0,4})?(?:name|account|acct|amount|reference|date|status|id\b|no\b|number)/i;

/**
 * True when text the payer controls looks like a receipt label. The parsers
 * have their own guards; the payment check applies this on top, for every
 * bank, so a layout change cannot quietly reopen the hole.
 */
export function looksLikeReceiptLabel(text: string | undefined): boolean {
  return !!text && RECEIPT_LABEL_RE.test(text.slice(0, 1000));
}
