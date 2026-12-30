/**
 * Turns a bank's answer into a receipt. Most banks need nothing special; the ones that do have a line
 * in READERS.
 */
import { err, ok, type Bank, type ChekError, type ChekErrorCode, type ParsedReceipt, type Result } from "./types";
import { gateFailureMessage } from "./gate";
import type { RegisteredParser } from "./parsers/registry";
import { AbayParser } from "./parsers/abay";
import { AmharaParser, AMHARA_NOT_FOUND, AMHARA_UNCONFIRMED } from "./parsers/amhara";
import type { BOAParser } from "./parsers/boa";
import { BunnaParser } from "./parsers/bunna";
import { CBEParser } from "./parsers/cbe";
import { CBEBirrParser } from "./parsers/cbebirr";
import { DashenParser, DASHEN_NOT_FOUND } from "./parsers/dashen";
import { HijraParser } from "./parsers/hijra";
import { MpesaParser } from "./parsers/mpesa";
import { RammisParser } from "./parsers/rammis";
import { SiinqeeParser } from "./parsers/siinqee";
import { WegagenParser } from "./parsers/wegagen";
import { ZamZamParser } from "./parsers/zamzam";
import { ZemenParser } from "./parsers/zemen";

export const BOA_NOT_FOUND =
  "BOA has no receipt with this reference and account. BOA files some receipts under the payer's account: if you entered the receiving account, try the last 5 digits of the source account.";
export const BOA_UNREADABLE = "BOA sent an answer chek could not read, so the receipt is not confirmed. Try again in a minute.";
export const CBEBIRR_EMPTY_SHELL_MESSAGE =
  "CBE Birr sent back an empty receipt page, so this could not be confirmed. The receipt number and payer phone number may not match: check both, or open the receipt on CBE Birr's own site.";
export const SIINQEE_NOT_CONFIRMED =
  "Siinqee Bank's page did not show a successful transaction for this reference, so it cannot be confirmed as a receipt. Check the reference (letter case matters) or ask the sender for the receipt link.";
const OTHER_REFERENCE = gateFailureMessage({ ok: false, reason: "reference" });

export interface Answer {
  data: string | Buffer;
  contentType: string;
  /** The reference that was asked for. */
  ref: string;
  /** The page it came from. */
  url: string;
  parser: RegisteredParser;
}

type Refusal = { code: ChekErrorCode; message: string; detail?: string } | { unreachable: string; url?: string };
type Read = ParsedReceipt | Refusal;

const unreadable = (message: string): Refusal => ({ code: "unreadable", message });
const notFound = (message: string): Refusal => ({ code: "notFound", message });
const bytes = (data: string | Buffer) => (Buffer.isBuffer(data) ? data : Buffer.from(data));
const isPdf = (b: Buffer) => b.toString("ascii", 0, 4).includes("%PDF");

/** Banks that send a PDF. */
function pdf(
  extract: (b: Buffer) => Promise<string>,
  parse: (text: string, ref: string) => ParsedReceipt | { parsed: ParsedReceipt; referenceMismatch?: boolean },
  hint: string,
) {
  return async ({ data, ref }: Answer): Promise<Read> => {
    const b = bytes(data);
    if (!isPdf(b)) return unreadable(`The bank did not return a valid receipt PDF. ${hint}`);
    const r = parse(await extract(b), ref);
    const { parsed, referenceMismatch } = "parsed" in r ? r : { parsed: r, referenceMismatch: false };
    if (parsed.verified) return parsed;
    return referenceMismatch ? { code: "gate:reference", message: OTHER_REFERENCE } : unreadable(`Could not parse the receipt PDF. ${hint}`);
  };
}

const REFNO_HINT = "Check the number after refNo= in the receipt QR link.";
const dashenPdf = pdf((b) => DashenParser.extractPdfText(b), (t) => DashenParser.parsePdfText(t), "Check the FT Ref.");

const READERS: Record<string, (a: Answer) => Read | Promise<Read>> = {
  cbe: pdf((b) => CBEParser.extractPdfText(b), (t) => CBEParser.parsePdfText(t), "The reference or account may be incorrect."),
  zemen: pdf((b) => ZemenParser.extractPdfText(b), (t, ref) => ZemenParser.parsePdfText(t, ref), "Check the reference number."),
  hijra: pdf((b) => HijraParser.extractPdfText(b), (t, ref) => HijraParser.readPdfText(t, ref), REFNO_HINT),
  rammis: pdf((b) => RammisParser.extractPdfText(b), (t, ref) => RammisParser.readPdfText(t, ref), REFNO_HINT),

  dashen(a) {
    if (isPdf(bytes(a.data))) return dashenPdf(a);
    const parsed = a.parser.parse(a.data, a.contentType);
    if (parsed.verified) return parsed;
    return /transaction not found/i.test(a.data.toString().slice(0, 4096))
      ? notFound(DASHEN_NOT_FOUND)
      : unreadable("Could not read the Dashen receipt. Check the FT Ref.");
  },

  // A wrong phone and a fake receipt give the same empty page, so it is never "not found".
  async cbebirr({ data, url }) {
    const b = bytes(data);
    const html = CBEBirrParser.isPdf(b) ? null : b.toString("utf8");
    const parsed = CBEBirrParser.parseText(html === null ? await CBEBirrParser.extractPdfText(b) : CBEBirrParser.htmlToText(html));
    if (parsed.verified) return parsed;
    return html && CBEBirrParser.isEmptyShell(html)
      ? { unreachable: CBEBIRR_EMPTY_SHELL_MESSAGE, url }
      : unreadable("Could not read the CBE Birr receipt. Check the receipt number and the payer phone number.");
  },

  // JSON around a base64 PDF.
  async mpesa({ data }) {
    const { parsed, envelope } = await MpesaParser.parseEnvelope(data);
    if (!envelope.ok) {
      if (envelope.reason === "upstream-error") {
        return notFound(`M-Pesa did not return a receipt for this transaction number${envelope.description ? ` (${envelope.description})` : ""}. Check the transaction number.`);
      }
      return unreadable(envelope.reason === "too-large" ? "M-Pesa returned a receipt larger than chek accepts." : "M-Pesa did not return a valid receipt.");
    }
    return parsed.verified ? parsed : unreadable("Could not read the M-Pesa receipt PDF. Check the transaction number.");
  },

  zamzam({ data, ref }) {
    const r = ZamZamParser.parseRecord(data, ref);
    if (r.parsed.verified) return r.parsed;
    return r.notFound ? notFound("ZamZam Bank has no receipt with this id. Check the number at the end of the receipt link.") : unreadable("Could not read the ZamZam Bank receipt.");
  },

  bunna({ data }) {
    const r = BunnaParser.parseAdvice(data);
    if (r.parsed.verified) return r.parsed;
    return r.notFound
      ? notFound("Bunna Bank did not return a receipt for this link. Check that the whole link was copied, or scan the receipt QR.")
      : unreadable("Could not read the Bunna Bank receipt.");
  },

  wegagen({ data, ref }) {
    const r = WegagenParser.parseRecord(data, ref);
    if (r.parsed.verified) return r.parsed;
    return r.notFound
      ? notFound("Wegagen Bank has no transaction with this share id. Check the 24 characters after ?id= in the share link.")
      : unreadable("Could not read the Wegagen Bank receipt.");
  },

  // What Siinqee says for an unknown reference has never been seen, so it is never "not found".
  async siinqee({ data, ref }) {
    const { parsed, miss } = await SiinqeeParser.parseResponse(data, ref);
    if (parsed.verified) return parsed;
    if (miss === "reference") return { code: "gate:reference", message: OTHER_REFERENCE };
    return { code: "unconfirmed", message: miss === "pdf" ? "Could not read the Siinqee Bank receipt PDF, so it cannot be confirmed as a receipt." : SIINQEE_NOT_CONFIRMED };
  },

  abay({ data, ref }) {
    const { parsed, miss } = AbayParser.parseInfo(data, ref);
    if (parsed.verified) return parsed;
    return miss === "reference"
      ? { code: "gate:reference", message: OTHER_REFERENCE }
      : unreadable("Could not read the Abay Bank receipt page. Check that the whole link was copied, or scan the receipt QR.");
  },

  amhara({ data, ref }) {
    const { parsed, miss, detail } = AmharaParser.parseRecord(data, ref);
    if (parsed.verified) return parsed;
    if (miss === "status") return { code: "gate:status", message: gateFailureMessage({ ok: false, reason: "status", detail }), detail };
    if (miss === "reference") return { code: "gate:reference", message: OTHER_REFERENCE };
    if (miss === "notFound") return notFound(AMHARA_NOT_FOUND);
    if (miss === "unconfirmed") return { code: "unconfirmed", message: AMHARA_UNCONFIRMED };
    return unreadable("Could not read the Amhara Bank receipt.");
  },

  boa({ data, contentType, parser }) {
    const r = (parser as BOAParser).parseLookup(data, contentType);
    if (r.parsed.verified) return r.parsed;
    return r.notFound ? { code: "notFound:otherAccount", message: BOA_NOT_FOUND } : { unreachable: BOA_UNREADABLE };
  },
};

const readPage = ({ data, contentType, parser }: Answer): Read => {
  const parsed = parser.parse(data, contentType);
  if (parsed.verified) return parsed;
  return parser.unreadableMessage ? unreadable(parser.unreadableMessage) : notFound("Receipt not found or invalid.");
};

export async function readAnswer(bank: Bank, answer: Answer): Promise<Result<ParsedReceipt, ChekError>> {
  const id = answer.parser.bankId;
  const r = await (Object.hasOwn(READERS, id) ? READERS[id] : readPage)(answer);
  if ("verified" in r) return ok(r);
  if ("unreachable" in r) return err({ kind: "ENDPOINT_ERROR", bank: bank.name, message: r.unreachable, ...(r.url ? { fallbackUrl: r.url } : {}) });
  return err({ kind: "EXTRACTION_ERROR", bank: bank.name, message: r.message, code: r.code, ...(r.detail ? { detail: r.detail } : {}) });
}
