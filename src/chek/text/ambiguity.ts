/** Guards against label injection. */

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

/** True when text the payer controls looks like a receipt label. */
export function looksLikeReceiptLabel(text: string | undefined): boolean {
  return !!text && RECEIPT_LABEL_RE.test(text.slice(0, 1000));
}
