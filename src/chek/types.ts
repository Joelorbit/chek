/** The words chek uses: a result, an error, a receipt, a bank. */

export type Result<T, E = ChekError> = { ok: true; value: T } | { ok: false; error: E };
export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });

/**
 * Why a bank's answer was not accepted. gate:* the record is missing something, or the payment did not
 * complete notFound the bank has no such receipt unreadable the bank answered in a shape chek does not
 * know unconfirmed the bank answered, but neither yes nor no qrMismatch the QR says something else
 * than the bank
 */
export type ChekErrorCode =
  | "gate:amount" | "gate:reference" | "gate:party" | "gate:status"
  | "notFound" | "notFound:otherAccount" | "unreadable" | "unconfirmed" | "qrMismatch";

export const isNotFoundCode = (code: ChekErrorCode | undefined): boolean => code === "notFound" || code === "notFound:otherAccount";

export type ChekError =
  | { kind: "BANK_NOT_SUPPORTED"; bank: string }
  | { kind: "REF_ERROR"; bank: string; message: string }
  /** The bank did not answer. `fallbackUrl` opens the receipt in a browser. */
  | { kind: "ENDPOINT_ERROR"; bank: string; message: string; fallbackUrl?: string }
  /** The bank answered, and it is not a confirmed payment. `checkedUrl` shows its answer. */
  | { kind: "EXTRACTION_ERROR"; bank: string; message: string; code?: ChekErrorCode; detail?: string; checkedUrl?: string }
  | { kind: "MISSING_INPUT"; field: string; message: string }
  | { kind: "INTERNAL_ERROR"; message: string };

const HTTP_STATUS: Record<ChekError["kind"], number> = {
  BANK_NOT_SUPPORTED: 404, REF_ERROR: 400, MISSING_INPUT: 400, ENDPOINT_ERROR: 502, EXTRACTION_ERROR: 422, INTERNAL_ERROR: 500,
};
export const errorToHttpStatus = (e: ChekError): number => HTTP_STATUS[e.kind];

export const errorToMessage = (e: ChekError): string => (e.kind === "BANK_NOT_SUPPORTED" ? `chek does not read receipts from "${e.bank}".` : e.message);

/** What a bank's own record says. */
export interface ParsedReceipt {
  verified: boolean;
  reference?: string;
  amount?: number;
  currency?: string;
  date?: string;
  senderName?: string;
  senderAccount?: string;
  receiverName?: string;
  receiverAccount?: string;
  transactionStatus?: string;
  transactionType?: string;
  reason?: string;
  branch?: string;
  raw?: string;
  invoiceNumber?: string;
  settledAmount?: number;
  stampDuty?: number;
  discountAmount?: number;
  serviceFee?: number;
  serviceFeeVat?: number;
  totalPaid?: number;
  amountInWords?: string;
  paymentMode?: string;
  paymentChannel?: string;
  bankAccountNumber?: string;
  bankAccountName?: string;
  orderId?: string;
}

/** A receipt as chek returns it. */
export interface Receipt extends Omit<ParsedReceipt, "raw"> {
  bank: string;
  bankCode: string;
  reference: string;
  /** The reference printed on the bank's record. Absent when it printed none. */
  bankReference?: string;
  sourceUrl: string;
  /** Read from a BOA QR while BOA was unreachable. Always `verified: false`: a QR can be forged. */
  decodedOnly?: boolean;
}

export interface VerifyRequest {
  bank: string;
  reference?: string;
  accountNumber?: string;
  phoneNumber?: string;
  qrData?: string;
  /** Read from a link or QR, not typed: its separators are kept. */
  fromLink?: boolean;
}

export interface HttpResult {
  status: number;
  data: string | Buffer;
  contentType: string;
}

export interface Pattern {
  source: string;
  flags: string;
}

export interface ReceiptFormat {
  id: string;
  status: "current" | "legacy" | "deprecated";
  parser?: string;
  /** Input only (a QR): read here, then checked through this other format. */
  via?: string;
  endpoint?: string;
  link?: string;
  inputs: { name: string; digits?: number }[];
  refPattern?: Pattern;
  headers?: Record<string, string>;
  receiptPage?: "redirect" | "pdf";
  missingHint?: string;
}

export interface Bank {
  id: string;
  name: string;
  shortName: string;
  type: "bank" | "wallet" | "mobile";
  /** Read from few or no real receipts so far. */
  beta?: boolean;
  /** Answers only networks inside Ethiopia. */
  geoBlocked?: boolean;
  parser: string;
  requiresAccount?: boolean;
  accountLabel?: string;
  accountDigits?: number;
  requiresPhone?: boolean;
  endpoint: string;
  color: string;
  refPattern?: Pattern;
  referenceExample?: string;
  formats: ReceiptFormat[];
}
