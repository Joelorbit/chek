/** chek in one function: give it a receipt, and your order if you have one. */
import { errorToHttpStatus, errorToMessage, type ChekError } from "./types";
import { banks, guessBanks } from "./banks";
import { looksLikeUrl } from "./input/links";
import { readQrPayload } from "./input/qr/chain";
import { checkPaid, parseOrder } from "./order/paid";
import { verify } from "./verify";

export interface CheckInput {
  /** A receipt link, a reference number, or the text of a receipt QR. */
  receipt?: unknown;
  /** Only for a typed reference that fits more than one bank. */
  bank?: unknown;
  /** Some older receipts need the receiving account too. */
  account?: unknown;
  /** CBE Birr needs the payer's phone. */
  phone?: unknown;
  order?: unknown;
}

export interface CheckResult {
  status: number;
  body: { verified: boolean; [field: string]: unknown };
}

/** The API's names for the inputs. */
const FIELD: Record<string, string> = { reference: "receipt", qrData: "receipt", accountNumber: "account", phoneNumber: "phone" };
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export async function check(input: CheckInput, relay?: string | null): Promise<CheckResult> {
  const receipt = text(input.receipt);
  let bank = text(input.bank);

  const order = input.order === undefined ? undefined : parseOrder(input.order);
  const no = (status: number, code: string, error: string, more = {}): CheckResult => ({
    status,
    body: { verified: false, ...(order ? { paid: false, problems: ["not_verified"] } : {}), code, error, ...more },
  });
  if (typeof order === "string") return no(400, "input", order, { field: "order" });

  const isQr = readQrPayload(receipt).format !== null;
  if (receipt && !bank && !isQr && !looksLikeUrl(receipt)) {
    const guesses = guessBanks(receipt);
    if (guesses.length !== 1) {
      const choices = (guesses.length ? guesses : banks).map((b) => b.id);
      return no(400, "input", "Which bank is this receipt from?", { field: "bank", choices });
    }
    bank = guesses[0].id;
  }

  const result = await verify({
    bank, accountNumber: text(input.account), phoneNumber: text(input.phone),
    ...(isQr ? { qrData: receipt } : { reference: receipt }),
  }, relay);
  if (result.ok) return { status: 200, body: { ...result.value, ...(order ? checkPaid(result.value, order) : {}) } };

  const e = result.error;
  return no(errorToHttpStatus(e), codeOf(e), errorToMessage(e), {
    ...(bank ? { bankCode: bank } : {}),
    ...(e.kind === "MISSING_INPUT" ? { field: FIELD[e.field] ?? e.field } : {}),
    ...(e.kind === "REF_ERROR" ? { field: "receipt" } : {}),
    ...(e.kind === "ENDPOINT_ERROR" && e.fallbackUrl ? { bankPage: e.fallbackUrl } : {}),
    ...(e.kind === "EXTRACTION_ERROR" && e.checkedUrl ? { bankPage: e.checkedUrl } : {}),
  });
}

function codeOf(e: ChekError): string {
  switch (e.kind) {
    case "MISSING_INPUT":
    case "REF_ERROR": return "input";
    case "BANK_NOT_SUPPORTED": return "unknownBank";
    case "ENDPOINT_ERROR": return "unreachable";
    case "INTERNAL_ERROR": return "internal";
    case "EXTRACTION_ERROR": return e.code ?? "unreadable";
  }
}
