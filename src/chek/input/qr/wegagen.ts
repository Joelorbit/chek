/** Wegagen Bank receipt QR (the QR printed on the receipt's detail page). */

/** Longest QR text considered at all. */
export const WEGAGEN_QR_MAX_INPUT = 4096;

/**
 * The share link inside the QR text. The port is optional: the receipt app prints `:8183`, and a link
 * without it still points at the same host.
 */
const SHARE_LINK_RE = /(?<!\S)https:\/\/transinfo\.wegagenbanksc\.com\.et(?::\d{1,5})?\/\?id=([A-Za-z0-9]{24})(?![A-Za-z0-9])/;

export type WegagenQrFailure = "notText" | "empty" | "tooLong" | "noLink" | "badId";

export type WegagenQrResult =
  | { ok: true; shareId: string }
  | { ok: false; reason: WegagenQrFailure };

const fail = (reason: WegagenQrFailure): WegagenQrResult => ({ ok: false, reason });

/**
 * Read the share id out of a Wegagen receipt QR. Never throws. A success only means a well-formed
 * share link was found: it is not a verification, and nothing else in the text is used.
 */
export function parseWegagenQr(input: unknown): WegagenQrResult {
  if (typeof input !== "string") return fail("notText");
  if (input.length > WEGAGEN_QR_MAX_INPUT * 4) return fail("tooLong");
  const text = input.trim();
  if (!text) return fail("empty");
  if (text.length > WEGAGEN_QR_MAX_INPUT) return fail("tooLong");

  const m = text.match(SHARE_LINK_RE);
  if (!m) return fail("noLink");
  const shareId = m[1];
  if (!/^[A-Za-z0-9]{24}$/.test(shareId)) return fail("badId");
  // The endpoint answers with the full record only for the id in capitals
  // (lowercase comes back without the party fields), so the canonical form
  // is what gets looked up.
  return { ok: true, shareId: shareId.toUpperCase() };
}

/** True when the text carries a well-formed Wegagen share link. */
export function isWegagenQrPayload(input: unknown): boolean {
  return parseWegagenQr(input).ok;
}
