/** Typed references: one canonical form per bank. */
import { canonicalBankCode } from "../banks";

/** Spaces (incl. NBSP), zero-width characters and dashes people copy along with a reference. */
const SEPARATORS_RE = /[\s\u200B-\u200D\u2060\uFEFF\-\u2010-\u2015\u2212]/g;
const ALNUM_RE = /^[A-Za-z0-9]+$/;

interface CaseRule {
  /** The canonical shape, tested on the uppercased compact form. */
  shape: RegExp;
  /**
   * Only references that already have this shape (case-insensitively) are changed. Used where a bank
   * has a second, case-sensitive format (CBE).
   */
  only?: RegExp;
  /** Start of a real reference, for the hint ("like FT26…"). */
  example: string;
}

/**
 * Banks whose typed reference is letters and digits printed in capitals, so lowercase input can only
 * be a typing difference.
 */
const CASE_RULES: Readonly<Record<string, CaseRule>> = Object.freeze({
  // Older CBE FT reference (core-banking id). Receipt IDs are left alone.
  cbe: { shape: /^FT[A-Z0-9]{8,12}$/, only: /^FT[A-Z0-9]{8,12}$/i, example: "FT26…" },
  // BOA: two letters then digits/letters (FT25SAMPLE06 for transfers).
  boa: { shape: /^[A-Z]{2}[A-Z0-9]{4,30}$/, example: "FT25…" },
  // Telebirr transaction number: 10 capitals and digits (DET…, CHQ…, DJA…).
  telebirr: { shape: /^[A-Z0-9]{10}$/, example: "DET0…" },
  // M-Pesa transaction id (the parser only accepts [A-Z0-9]{6,20}).
  mpesa: { shape: /^[A-Z0-9]{6,20}$/, example: "SE12…" },
  // Dashen FT Ref: 16 capitals and digits.
  dashen: { shape: /^[A-Z0-9]{16}$/, example: "B22W…" },
  // CBE Birr TID from the receipt link: 10 or 11 capitals and digits.
  cbebirr: { shape: /^[A-Z0-9]{10,11}$/, example: "DTS4…" },
  // Amhara FT reference: FT, 5 digits (year + day of year), 5 capitals and digits.
  amhara: { shape: /^FT\d{5}[A-Z0-9]{5}$/, example: "FT26…" },
});

/**
 * Banks whose receipt id is digits only: spaces are dropped, there is no case. Dashes are kept, so a
 * range-like "1-9" reaches the numeric validator and is rejected rather than becoming receipt 19.
 */
const DIGIT_BANKS = new Set(["zamzam", "hijra", "rammis"]);
/** Spaces (incl. NBSP) and zero-width characters only: no dashes. */
const WHITESPACE_RE = /[\s\u200B-\u200D\u2060\uFEFF]/g;

/**
 * One spelling of a Bunna receipt token: URL-decoded once, "+" restored where it became a space,
 * base64url mapped to standard base64, padding added.
 */
export function canonicalBunnaToken(value: string): string {
  const trimmed = value.trim();
  let s = trimmed;
  if (s.includes("%")) {
    try {
      s = decodeURIComponent(s);
    } catch {
      return trimmed;
    }
  }
  s = s.replace(/ /g, "+").replace(/-/g, "+").replace(/_/g, "/");
  const m = /^([A-Za-z0-9+/]+)={0,2}$/.exec(s);
  if (!m || m[1].length % 4 === 1) return trimmed;
  return m[1] + "=".repeat((4 - (m[1].length % 4)) % 4);
}

/** True when chek uppercases this bank's typed references. */
export function isCaseInsensitiveBank(bank: string | undefined | null): boolean {
  return Object.hasOwn(CASE_RULES, canonicalBankCode(bank));
}

/** Banks chek uppercases references for (manifest ids). */
export const CASE_INSENSITIVE_BANKS: readonly string[] = Object.freeze(Object.keys(CASE_RULES));

function compact(value: string): string {
  return value.replace(SEPARATORS_RE, "");
}

export interface CanonicalOptions {
  /** Drop spaces and dashes inside the reference (typed input). */
  compact?: boolean;
}

/** The canonical form of a typed or extracted reference for `bank`. */
export function canonicalReference(bank: string | undefined | null, reference: string, opts: CanonicalOptions = {}): string {
  if (typeof reference !== "string") return reference;
  const trimmed = reference.trim();
  if (!trimmed) return trimmed;
  const key = canonicalBankCode(bank);
  const doCompact = opts.compact !== false;
  if (key === "bunna") return canonicalBunnaToken(trimmed);
  if (DIGIT_BANKS.has(key)) {
    if (!doCompact) return trimmed;
    const c = trimmed.replace(WHITESPACE_RE, "");
    return /^\d+$/.test(c) ? c : trimmed;
  }
  const rule = Object.hasOwn(CASE_RULES, key) ? CASE_RULES[key] : undefined;
  if (!rule) return trimmed;
  if (doCompact) {
    const c = compact(trimmed).toUpperCase();
    if (c !== trimmed.toUpperCase() && rule.shape.test(c)) return c;
  }
  if (!ALNUM_RE.test(trimmed)) return trimmed;
  if (rule.only && !rule.only.test(trimmed)) return trimmed;
  return trimmed.toUpperCase();
}

/**
 * Whether a "not found" (or a rejected reference) deserves the hint that references are capitals and
 * digits: the user typed lowercase letters, spaces or dashes, or the reference does not have the
 * bank's usual shape.
 */
export function referenceLooksOff(bank: string | undefined | null, typed: string | undefined | null): boolean {
  const key = canonicalBankCode(bank);
  const rule = Object.hasOwn(CASE_RULES, key) ? CASE_RULES[key] : undefined;
  if (!rule || typeof typed !== "string") return false;
  const trimmed = typed.trim();
  if (!trimmed || /^[a-z][a-z0-9+.-]*:/i.test(trimmed) || trimmed.includes("/")) return false;
  const c = compact(trimmed);
  // A CBE Receipt ID is mixed case by design: no hint for it.
  if (rule.only && !rule.only.test(c)) return false;
  if (/[a-z]/.test(trimmed) || c !== trimmed) return true;
  return !rule.shape.test(c);
}

/** The start of a real reference for the hint ("FT26…"), or undefined. */
export function referenceExample(bank: string | undefined | null): string | undefined {
  const key = canonicalBankCode(bank);
  return Object.hasOwn(CASE_RULES, key) ? CASE_RULES[key].example : undefined;
}
