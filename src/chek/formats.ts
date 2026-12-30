/**
 * A bank can have several receipt formats, newest first (CBE: a Receipt ID now, an FT number plus
 * account before).
 */
import type { Bank, ReceiptFormat } from "./types";

export const DEFAULT_ACCOUNT_DIGITS = 5;

/** The formats chek can fetch. */
export const supportedFormats = (bank: Pick<Bank, "formats">): ReceiptFormat[] => bank.formats.filter((f) => f.parser && f.status !== "deprecated");

export const formatNeeds = (f: ReceiptFormat, name: "account" | "phone"): boolean => f.inputs.some((i) => i.name === name);

export const matchesFormat = (f: ReceiptFormat, reference: string): boolean =>
  !f.refPattern || new RegExp(f.refPattern.source, f.refPattern.flags).test(reference.trim());

/** What the format needs next to the reference. */
export function extraFieldNeeds(f: ReceiptFormat | undefined, bank: Pick<Bank, "requiresAccount" | "requiresPhone">) {
  return f
    ? { needsAccount: formatNeeds(f, "account"), needsPhone: formatNeeds(f, "phone") }
    : { needsAccount: !!bank.requiresAccount, needsPhone: !!bank.requiresPhone };
}

export const accountDigitsFor = (f: ReceiptFormat | undefined, bank: Pick<Bank, "accountDigits">): number =>
  f?.inputs.find((i) => i.name === "account")?.digits ?? bank.accountDigits ?? DEFAULT_ACCOUNT_DIGITS;

export type FormatSelection =
  | { ok: true; format: ReceiptFormat | undefined }
  | { ok: false; format: ReceiptFormat; field: "accountNumber" | "phoneNumber"; message: string };

/** The first format that fits the reference and has everything it needs. */
export function selectFormat(
  bank: Pick<Bank, "formats">,
  input: { reference: string; accountNumber?: string; phoneNumber?: string },
): FormatSelection {
  const usable = supportedFormats(bank);
  const matching = usable.filter((f) => matchesFormat(f, input.reference));
  if (matching.length === 0) return { ok: true, format: usable[0] };

  const missing = (f: ReceiptFormat) =>
    formatNeeds(f, "account") && !input.accountNumber?.trim() ? "accountNumber" as const
    : formatNeeds(f, "phone") && !input.phoneNumber?.trim() ? "phoneNumber" as const
    : null;
  const ready = matching.find((f) => !missing(f));
  if (ready) return { ok: true, format: ready };

  const format = matching[0];
  const field = missing(format)!;
  const digits = format.inputs.find((i) => i.name === "account")?.digits;
  const message = format.missingHint ?? (field === "accountNumber"
    ? `This receipt needs the receiving account number${digits ? ` (at least the last ${digits} digits)` : ""}.`
    : "This receipt needs the payer's phone number.");
  return { ok: false, format, field, message };
}

/** The host of a URL template, or null. */
export function templateHost(template: string | undefined): string | null {
  if (!template || !/^https:\/\//i.test(template)) return null;
  try {
    return new URL(template.replace(/\{[^}]*\}/g, "x")).host.toLowerCase();
  } catch {
    return null;
  }
}

export const fillTemplate = (template: string, v: { ref: string; account?: string; phone?: string }): string =>
  template
    .replace(/\{ref\}/g, encodeURIComponent(v.ref))
    .replace(/\{account\}/g, encodeURIComponent(v.account ?? ""))
    .replace(/\{phone\}/g, encodeURIComponent(v.phone ?? ""));
