/** Post-parse verification gate. */
import type { ChekErrorCode, ParsedReceipt } from "./types";
import { classifyStatus } from "./text/status";

export type GateFailure = "amount" | "reference" | "party" | "status";

export type GateResult =
  | { ok: true }
  | { ok: false; reason: GateFailure; detail?: string };

export function normalizeReference(ref: string | undefined | null): string {
  return String(ref ?? "").replace(/\s+/g, "").toUpperCase();
}

/** Whether a returned reference is the one requested. */
export function sameReference(
  returned: string | undefined | null,
  requested: string | undefined | null,
  opts: { numeric?: boolean } = {}
): boolean {
  const a = normalizeReference(returned);
  const b = normalizeReference(requested);
  if (a === b) return true;
  if (opts.numeric && /^\d+$/.test(a) && /^\d+$/.test(b)) {
    return a.replace(/^0+(?=\d)/, "") === b.replace(/^0+(?=\d)/, "");
  }
  return false;
}

function present(v: unknown): boolean {
  return typeof v === "string" ? v.trim().length > 0 : false;
}

/**
 * Which banks are exempt from the reference match is not this gate's knowledge: it is passed in, from
 * the parser that knows how its own bank is looked up (BaseParser.referenceIsOpaqueToken, which the
 * verifier reads).
 */
export function verificationGate(
  parsed: ParsedReceipt,
  ctx: { referenceIsOpaqueToken?: boolean; referenceIsNumeric?: boolean; requestedReference?: string }
): GateResult {
  if (!parsed || parsed.verified !== true) {
    return { ok: false, reason: "party", detail: "parser did not accept the response" };
  }

  const amount = parsed.amount;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    return { ok: false, reason: "amount" };
  }

  if (ctx.referenceIsOpaqueToken !== true) {
    const returned = normalizeReference(parsed.reference);
    const requested = normalizeReference(ctx.requestedReference);
    if (returned && requested && !sameReference(returned, requested, { numeric: ctx.referenceIsNumeric === true })) {
      return { ok: false, reason: "reference", detail: String(parsed.reference).slice(0, 64) };
    }
  }

  const hasParty =
    present(parsed.senderName) ||
    present(parsed.receiverName) ||
    present(parsed.senderAccount) ||
    present(parsed.receiverAccount);
  if (!hasParty) {
    return { ok: false, reason: "party" };
  }

  if (classifyStatus(parsed.transactionStatus) === "failure") {
    return { ok: false, reason: "status", detail: String(parsed.transactionStatus).slice(0, 40) };
  }

  return { ok: true };
}

/** User-facing message for a gate failure. No em-dashes in this copy. */
export function gateFailureMessage(result: Extract<GateResult, { ok: false }>): string {
  switch (result.reason) {
    case "status":
      return `The bank lists this transaction as "${result.detail}". It is not a completed payment.`;
    case "reference":
      return "The bank returned a receipt with a different reference than the one you entered.";
    case "amount":
      return "The bank's response has no valid amount, so it cannot be confirmed as a receipt.";
    case "party":
    default:
      return "The bank's response is missing the payer and receiver, so it cannot be confirmed as a receipt.";
  }
}

/** The same failure as a ChekErrorCode, for error payloads. */
export function gateErrorCode(reason: GateFailure): ChekErrorCode {
  const codes: Record<GateFailure, ChekErrorCode> = {
    amount: "gate:amount",
    reference: "gate:reference",
    party: "gate:party",
    status: "gate:status",
  };
  return codes[reason];
}
