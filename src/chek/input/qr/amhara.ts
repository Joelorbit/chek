/** Amhara Bank receipt QR. */
/**
 * An Amhara FT reference: FT + 2-digit year + 3-digit day of year + 5 letters and digits (12
 * characters).
 */
export const AMHARA_REF_RE = /^FT\d{5}[A-Z0-9]{5}$/;

/** Longest payload considered at all (the real one is under 70 characters). */
export const AMHARA_QR_MAX_INPUT = 512;

const ALLOWED_KEYS = new Set(["transactionId", "creditAccountNo"]);

export type AmharaQrFailure = "notText" | "tooLong" | "notJson" | "badShape" | "badId";

export type AmharaQrResult = { ok: true; reference: string } | { ok: false; reason: AmharaQrFailure };

const fail = (reason: AmharaQrFailure): AmharaQrResult => ({ ok: false, reason });

/** Read the FT reference out of an Amhara receipt QR. Never throws. */
export function parseAmharaQr(input: unknown): AmharaQrResult {
  if (typeof input !== "string") return fail("notText");
  const text = input.trim();
  if (text.length > AMHARA_QR_MAX_INPUT) return fail("tooLong");
  if (!text.startsWith("{") || !text.endsWith("}")) return fail("notJson");
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return fail("notJson");
  }
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return fail("badShape");
  const o = doc as Record<string, unknown>;
  const keys = Object.keys(o);
  if (!keys.includes("transactionId") || keys.some((k) => !ALLOWED_KEYS.has(k))) return fail("badShape");
  if (typeof o.transactionId !== "string") return fail("badId");
  const reference = o.transactionId.trim().toUpperCase();
  if (!AMHARA_REF_RE.test(reference)) return fail("badId");
  return { ok: true, reference };
}

/** True when the text is an Amhara receipt QR payload. */
export function isAmharaQrPayload(input: unknown): boolean {
  return parseAmharaQr(input).ok;
}
