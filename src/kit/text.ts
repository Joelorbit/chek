/** Finds the receipt link or reference in the text of a screenshot or message. */
const LABEL = /(?:reference|ref(?:erence)?\s*(?:no|number)|transaction\s*(?:id|no|number|ref)|invoice\s*(?:no|number)|receipt\s*(?:no|number|id))[^A-Za-z0-9\n]*\n?\s*([A-Z0-9-]{8,30})\b/gi;
const LINK = /https:\/\/(?:[^\s"'<>/]+\.et|receipts?\.[^\s"'<>/]+|awashpay\.awashbank\.com|cs\.bankofabyssinia\.com)(?::\d+)?\/[^\s"'<>]+/i;

/** Telebirr numbers and FT references: the ones printed without a label. */
const COMMON = [/^[A-Z0-9]{10}$/, /^FT[A-Z0-9]{8,12}$/];

export const linkInText = (text: string): string | null => text.match(LINK)?.[0] ?? null;

export function referenceInText(text: string, patterns: RegExp[] = COMMON): string | null {
  const link = linkInText(text);
  if (link) return link;
  const real = (t: string) => /\d/.test(t) && /[A-Z]/i.test(t);
  const labelled = [...text.matchAll(LABEL)].map((m) => m[1]).find(real);
  if (labelled) return labelled;
  const words = text.match(/\b[A-Z0-9]{10,24}\b/g) ?? [];
  return words.find((w) => real(w) && patterns.some((p) => p.test(w))) ?? null;
}
