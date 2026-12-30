/** Telebirr and M-Pesa drop every connection from outside Ethiopia. */
import { err, ok, type Bank, type ChekError, type ChekErrorCode, type Receipt, type Result } from "./types";
import { sameReference, verificationGate } from "./gate";

/** Marks a request that already came through one chek. */
export const RELAY_HEADER = "x-chek-relay";
const TIMEOUT_MS = 25_000;
const MAX_BYTES = 64 * 1024;

export function relayUrl(raw = process.env.CHEK_RELAY): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && !url.username ? `${url.origin}/api/verify` : null;
  } catch {
    return null;
  }
}

export async function askRelay(url: string, bank: Bank, ref: string, fallbackUrl: string): Promise<Result<Receipt, ChekError>> {
  const down = err({
    kind: "ENDPOINT_ERROR" as const, bank: bank.name, fallbackUrl,
    message: `chek could not reach ${bank.shortName} right now. Try again, or open the receipt yourself.`,
  });

  let body: Record<string, unknown>;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", [RELAY_HEADER]: "1", ...(process.env.CHEK_RELAY_KEY ? { Authorization: `Bearer ${process.env.CHEK_RELAY_KEY}` } : {}) },
      body: JSON.stringify({ bank: bank.id, receipt: ref }),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await res.text();
    if (text.length > MAX_BYTES) return down;
    body = JSON.parse(text);
  } catch {
    return down;
  }
  if (!body || typeof body !== "object") return down;

  if (body.verified === true) {
    const receipt = body as unknown as Receipt;
    const genuine = receipt.bankCode === bank.id && sameReference(receipt.reference, ref) && verificationGate(receipt, { requestedReference: ref }).ok;
    return genuine ? ok(receipt) : down;
  }
  // Only the bank's own "no" is passed on. Anything else means nobody was asked.
  if (typeof body.code !== "string" || typeof body.error !== "string" || !/^(notFound|unreadable|unconfirmed|gate:\w+)$/.test(body.code)) return down;
  return err({ kind: "EXTRACTION_ERROR", bank: bank.name, message: body.error, code: body.code as ChekErrorCode, checkedUrl: fallbackUrl });
}
