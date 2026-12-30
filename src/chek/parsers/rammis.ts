/** Rammis Bank parser. */
import { BaseParser } from "./base";
import type { ParsedReceipt } from "../types";
import type { Checked } from "../input/check";
import { checkRefNo, extractPdfLines, parseTransactionReceipt, readTransactionReceipt } from "./hijra";

export class RammisParser extends BaseParser {
  readonly bankId = "rammis";
  readonly bankName = "Rammis Bank";
  readonly responseType = "pdf" as const;
  // Looked up by the printed TNX-REF itself, so the gate compares it.
  readonly referenceIsOpaqueToken = false;
  // A plain number: the gate ignores leading zeros (000123 = 123), as the parser does.
  readonly referenceIsNumeric = true;

  normalizeReference(ref: string): Checked<string> {
    return checkRefNo(ref, this.bankName);
  }

  buildUrl(ref: string): string {
    const id = checkRefNo(ref, this.bankName);
    if (!id.ok) throw new Error(id.message);
    return `https://invoice.rammisbank.et/pdf?refNo=${encodeURIComponent(id.value)}`;
  }

  parse(_data: string | Buffer, _contentType: string): ParsedReceipt {
    // PDF parsing is async; the verifier calls extractPdfText + parsePdfText.
    return { verified: false };
  }

  static parsePdfText(text: string, lookup?: string): ParsedReceipt {
    return parseTransactionReceipt(text, "Rammis Bank", lookup);
  }

  /** parsePdfText plus whether the printed reference differs from `lookup`. */
  static readPdfText(text: string, lookup?: string): { parsed: ParsedReceipt; referenceMismatch: boolean } {
    return readTransactionReceipt(text, "Rammis Bank", lookup);
  }

  static extractPdfText(data: Buffer): Promise<string> {
    return extractPdfLines(data);
  }
}
