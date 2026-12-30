/** Asks a bank for one receipt. */
import { err, isNotFoundCode, ok, type Bank, type ChekError, type ParsedReceipt, type Receipt, type Result, type VerifyRequest } from "./types";
import { getBank } from "./banks";
import { accountDigitsFor, extraFieldNeeds, fillTemplate, selectFormat } from "./formats";
import { gateErrorCode, gateFailureMessage, verificationGate } from "./gate";
import { checkAccountSuffix, checkPhone, checkReference } from "./input/check";
import { readQrPayload } from "./input/qr/chain";
import { resolveReference, type ResolvedReference } from "./input/resolve";
import { getParser } from "./parsers";
import type { BOAParser } from "./parsers/boa";
import { readAnswer } from "./read";
import { askRelay, relayUrl } from "./relay";

type Checked = Promise<Result<Receipt, ChekError>>;

export const LOCAL_ONLY_MESSAGE =
  "This receipt link only opens on Ethiopian networks, so chek's server can't check it. Open it on a phone on an Ethiopian network and compare the amount, the receiver and the date.";
export const BOA_QR_NOT_FOUND = "BOA has no receipt for the reference and accounts on this QR code.";
const MAX_QR_LENGTH = 4096;

const missing = (field: string, message: string) => err({ kind: "MISSING_INPUT" as const, field, message });
const trimmed = (v: unknown) => (typeof v === "string" ? v.trim() || undefined : undefined);

/** Never throws. `relay` is null when another chek is asking, so two relays cannot call each other forever. */
export async function verify(request: VerifyRequest, relay: string | null = relayUrl()): Checked {
  try {
    return await resolve(request, relay);
  } catch {
    return err({ kind: "INTERNAL_ERROR", message: "Something went wrong in chek. Try again." });
  }
}

// ─── What was sent: a QR, a link or a reference ─────────────────────

async function resolve(request: VerifyRequest, relay: string | null): Checked {
  const bank = trimmed(request.bank)?.toLowerCase();
  const reference = trimmed(request.reference);
  const qrData = trimmed(request.qrData);
  const extra = { accountNumber: trimmed(request.accountNumber), phoneNumber: trimmed(request.phoneNumber) };

  if (!qrData) {
    if (!reference) return missing("reference", "Send a receipt link, a reference number or the text of a receipt QR.");
    return ask(resolveReference({ bank, reference, ...extra, fromLink: request.fromLink }), "reference", "chek does not know this link. Paste the reference number instead.", relay);
  }

  if (qrData.length > MAX_QR_LENGTH) return missing("qrData", "This QR code holds too much text to be a receipt.");
  const qr = readQrPayload(qrData);
  if (qr.format && bank && bank !== qr.format) return otherBank(qr.format);
  if (qr.format === "boa") return verifyBoaQr(qrData, relay);
  if (qr.format) return resolve({ bank: qr.format, reference: qr.reference, fromLink: true }, relay);

  const read = resolveReference({ bank, reference: qrData, ...extra, fromLink: true });
  if (read.kind === "link" && read.link.bank === "cbebirr") {
    if (bank && bank !== "cbebirr") return otherBank("cbebirr");
    // The phone inside the QR belongs to its receipt number, so it wins over a typed one.
    read.input.phoneNumber = read.link.phoneNumber ?? extra.phoneNumber;
  }
  return ask(read, "qrData", "This QR code is not a receipt chek knows.", relay);
}

function otherBank(id: string) {
  return missing("bank", `This QR code belongs to ${getBank(id)!.shortName}, not to the bank you chose.`);
}

async function ask(read: ReturnType<typeof resolveReference>, field: string, unknownLink: string, relay: string | null): Checked {
  if (read.kind === "unrecognised-link") return missing(field, unknownLink);
  if (read.kind === "link" && read.link.localOnlyUrl) {
    return err({ kind: "ENDPOINT_ERROR", bank: getBank(read.link.bank)!.name, message: LOCAL_ONLY_MESSAGE, fallbackUrl: read.link.localOnlyUrl });
  }
  return askBank(read.input, relay);
}

// ─── One request to the bank ────────────────────────────────────────

async function askBank(input: ResolvedReference, relay: string | null): Checked {
  if (!input.bank) return missing("bank", "Which bank is this receipt from?");
  const bank = getBank(input.bank);
  if (!bank) return err({ kind: "BANK_NOT_SUPPORTED", bank: input.bank.slice(0, 32) });

  const selection = selectFormat(bank, input);
  if (!selection.ok) return missing(selection.field, selection.message);
  const { format } = selection;
  const parser = getParser(format?.parser ?? bank.id);
  if (!parser) return err({ kind: "BANK_NOT_SUPPORTED", bank: bank.id });

  const { needsAccount, needsPhone } = extraFieldNeeds(format, bank);
  let account: string | undefined;
  let phone: string | undefined;
  if (needsAccount) {
    if (!input.accountNumber) return missing("accountNumber", "This receipt needs the account number.");
    const c = checkAccountSuffix(input.accountNumber, accountDigitsFor(format, bank));
    if (!c.ok) return missing("accountNumber", c.message);
    account = c.value;
  }
  if (needsPhone) {
    if (!input.phoneNumber) return missing("phoneNumber", "This receipt needs the payer's phone number.");
    let c = checkPhone(input.phoneNumber);
    if (c.ok && parser.normalizePhone) c = parser.normalizePhone(c.value);
    if (!c.ok) return missing("phoneNumber", c.message);
    phone = c.value;
  }

  const refCheck = parser.normalizeReference(input.reference);
  if (!refCheck.ok) return err({ kind: "REF_ERROR", bank: bank.name, message: refCheck.message });
  const ref = refCheck.value;
  let url: string;
  try {
    url = parser.buildUrl(ref, account, phone);
  } catch (e) {
    return err({ kind: "REF_ERROR", bank: bank.name, message: e instanceof Error ? e.message : "This reference is not valid." });
  }

  if (bank.geoBlocked && relay) return askRelay(relay, bank, ref, url);

  const page = format?.link ? fillTemplate(format.link, { ref, account, phone }) : url;
  const refuse = (error: ChekError) => err(error.kind === "EXTRACTION_ERROR" ? { ...error, checkedUrl: page } : error);

  const fetched = await parser.fetchReceipt(ref, account, phone, { fallbackUrl: url });
  if (!fetched.ok) return refuse(fetched.error);
  const { data, contentType } = fetched.value;
  const read = await readAnswer(bank, { data, contentType, ref, url, parser });
  if (!read.ok) return refuse(read.error);

  const gate = verificationGate(read.value, {
    referenceIsOpaqueToken: parser.referenceIsOpaqueToken,
    referenceIsNumeric: parser.referenceIsNumeric === true,
    requestedReference: ref,
  });
  if (!gate.ok) {
    return refuse({
      kind: "EXTRACTION_ERROR", bank: bank.name, message: gateFailureMessage(gate), code: gateErrorCode(gate.reason),
      ...(gate.reason === "status" && gate.detail ? { detail: gate.detail } : {}),
    });
  }
  return ok(toReceipt(read.value, bank, ref, format?.receiptPage === "redirect" ? page : url));
}

function toReceipt(parsed: ParsedReceipt, bank: Bank, ref: string, sourceUrl: string): Receipt {
  const fields = { ...parsed };
  delete fields.raw;
  return {
    ...fields, verified: true, bank: bank.name, bankCode: bank.id, sourceUrl,
    reference: parsed.reference || ref,
    ...(parsed.reference ? { bankReference: parsed.reference } : {}),
  };
}

// ─── BOA's encrypted QR ─────────────────────────────────────────────

/**
 * The key is public, so anyone can make a BOA QR. It is only used to know what to ask BOA, and a QR
 * whose amount differs from BOA's is refused.
 */
async function verifyBoaQr(qrData: string, relay: string | null): Checked {
  const bank = getBank("boa")!;
  const qr = (getParser("boa") as BOAParser).decryptQr(qrData);
  const refuse = (message: string, code: "unreadable" | "notFound" | "qrMismatch" = "unreadable") => err({ kind: "EXTRACTION_ERROR" as const, bank: bank.name, message, code });

  if (!qr.reference) return refuse("Could not decrypt the QR code. It may be malformed or not a BOA receipt.");
  const ref = checkReference(qr.reference);
  if (!ref.ok) return refuse("The QR code does not contain a valid BOA reference, so it can't be checked with the bank.");
  const digits = accountDigitsFor(undefined, bank);
  const suffix = (account?: string) => {
    const c = account ? checkAccountSuffix(account, digits) : null;
    return c?.ok ? c.value : null;
  };
  const receiver = suffix(qr.receiverAccount);
  const sender = suffix(qr.senderAccount);
  if (!receiver) return refuse("The QR code does not contain a full receiving account number, so it can't be checked with the bank.");

  const lookup = (accountNumber: string) => resolve({ bank: "boa", reference: ref.value, accountNumber, fromLink: true }, relay);
  const noRecord = (r: Awaited<Checked>) => !r.ok && r.error.kind === "EXTRACTION_ERROR" && isNotFoundCode(r.error.code);

  let result = await lookup(receiver);
  // BOA files some receipts under the payer's account. Only a found receipt replaces its "no".
  if (noRecord(result) && sender && sender !== receiver) {
    const bySender = await lookup(sender);
    if (bySender.ok) result = bySender;
  }

  if (result.ok) {
    const { amount } = result.value;
    const differs = qr.amount !== undefined && amount !== undefined && Math.abs(qr.amount - amount) > 0.009;
    return differs ? refuse("The QR code does not match the bank's record for this receipt.", "qrMismatch") : result;
  }
  if (noRecord(result)) return err({ ...result.error, message: BOA_QR_NOT_FOUND, code: "notFound" } as ChekError);
  if (result.error.kind !== "ENDPOINT_ERROR") return result;
  return ok({ ...toReceipt(qr, bank, ref.value, "qr://boa"), verified: false, decodedOnly: true });
}
