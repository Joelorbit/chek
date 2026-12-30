/** Reading a request's reference, once. */
import { detectBankFromUrl, isUrl, looksLikeUrl } from "./links";
import { canonicalReference } from "./case";
import type { DetectedReceipt } from "./links";

/** The request fields that decide what the bank is asked for. */
export interface ReferenceInput {
  bank?: string;
  reference?: string;
  accountNumber?: string;
  phoneNumber?: string;
  /**
   * The reference came from a receipt link or a QR payload, not a keyboard: canonicalReference() then
   * uppercases it but never drops its separators.
   */
  fromLink?: boolean;
}

/** The request after its reference has been read: what the bank is asked. */
export interface ResolvedReference {
  bank?: string;
  reference: string;
  accountNumber?: string;
  phoneNumber?: string;
  /**
   * Already applied to `reference` above. It travels with the result so the result can be resolved
   * again without being compacted on the second pass.
   */
  fromLink: boolean;
}

export type ReferenceRead =
  /** A receipt link chek recognises; `link` is what the link itself said. */
  | { kind: "link"; link: DetectedReceipt; input: ResolvedReference }
  /** No URL syntax: a typed reference, or one a QR printed. */
  | { kind: "not-a-link"; input: ResolvedReference }
  /** URL syntax chek does not recognise: reject, never fetch. */
  | { kind: "unrecognised-link" };

/** Read the reference out of a request, or report that its URL syntax is not a receipt link chek knows. */
export function resolveReference(input: ReferenceInput): ReferenceRead {
  const reference = (input.reference ?? "").trim();
  const accountNumber = input.accountNumber?.trim() || undefined;
  const phoneNumber = input.phoneNumber?.trim() || undefined;

  if (looksLikeUrl(reference)) {
    const link = isUrl(reference) ? detectBankFromUrl(reference) : null;
    if (!link) return { kind: "unrecognised-link" };
    return {
      kind: "link",
      link,
      input: {
        bank: link.bank,
        // A link's reference is never compacted: whatever the bank put in
        // its own URL is what it is looked up by.
        reference: canonicalReference(link.bank, link.reference, { compact: false }),
        // What was typed wins; the link only fills what is missing. The one
        // place that does the opposite is the CBE Birr QR branch, where the
        // pair the QR was issued for is the only pair the bank answers for.
        accountNumber: accountNumber ?? (link.accountNumber || undefined),
        phoneNumber: phoneNumber ?? (link.phoneNumber || undefined),
        fromLink: true,
      },
    };
  }

  return {
    kind: "not-a-link",
    input: {
      bank: input.bank,
      // Already canonical, and canonicalReference() is idempotent for the
      // same flags, so resolving this result again changes nothing.
      reference: canonicalReference(input.bank, reference, { compact: input.fromLink !== true }),
      accountNumber,
      phoneNumber,
      fromLink: input.fromLink === true,
    },
  };
}
