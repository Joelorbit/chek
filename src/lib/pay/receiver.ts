/**
 * Was the money sent to one of the accounts the merchant expects?
 *
 * Banks usually mask the account ("1****6171"). A masked match shows only a few
 * digits, which anyone can arrange by opening accounts until the last four
 * agree, so on its own it proves nothing. The rule:
 *
 *   - full account printed and equal: a match;
 *   - masked account, consistent digits AND the same holder name: a match;
 *   - anything less (name only, digits only, nothing printed): not a match.
 */
import type { Receipt } from "../core/types";

export interface ExpectedReceiver {
  name: string;
  account: string;
}

export type ReceiverMatch = "full-account" | "masked-account-and-name" | "none" | "not-shown";

const MIN_VISIBLE_DIGITS = 4;

/** Case, spacing, punctuation and honorifics do not change who a name is. */
export function normalizeName(v: string | undefined): string {
  return (v ?? "")
    .normalize("NFKC")
    .toUpperCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/^(?:MR|MRS|MS|DR|ATO|WRO|WZRO|WRT|W RO|W RT) /, "")
    .replace(/ +/g, " ");
}

/** Digits only; Ethiopian phone numbers in one form (2519XXXXXXXX). */
export function normalizeAccount(v: string): string {
  const d = v.replace(/[\s+.-]/g, "");
  if (/^0[79]\d{8}$/.test(d)) return `251${d.slice(1)}`;
  if (/^[79]\d{8}$/.test(d)) return `251${d}`;
  return d;
}

/** "full" / "masked" / "no". Mask characters stand for one or more hidden digits. */
export function compareAccount(shown: string | undefined, expected: string): "full" | "masked" | "no" {
  const raw = (shown ?? "").replace(/[\s+.-]/g, "");
  const want = normalizeAccount(expected);
  if (!raw || !want) return "no";
  if (/^\d+$/.test(raw)) return normalizeAccount(raw) === want ? "full" : "no";
  if (!/^\d*[*xX]+\d*$/.test(raw)) return "no";
  const [, head, tail] = /^(\d*)[*xX]+(\d*)$/.exec(raw)!;
  // The last four digits must be visible: they are what tells accounts apart.
  if (tail.length < MIN_VISIBLE_DIGITS) return "no";
  // A phone can be printed 09****1234 while the merchant wrote 2519...1234.
  const forms = /^251[79]\d{8}$/.test(want) ? [want, `0${want.slice(3)}`, want.slice(3)] : [want];
  const ok = forms.some((f) => f.length > head.length + tail.length && f.startsWith(head) && f.endsWith(tail));
  return ok ? "masked" : "no";
}

/** The credited side(s) a receipt shows. Telebirr-to-bank prints the real account separately. */
function creditedParties(r: Receipt): { name?: string; account?: string }[] {
  if (r.bankCode === "telebirr" && r.bankAccountNumber) {
    return [{ name: r.bankAccountName, account: r.bankAccountNumber }];
  }
  return [{ name: r.receiverName, account: r.receiverAccount }];
}

export function matchReceiver(r: Receipt, expected: readonly ExpectedReceiver[]): ReceiverMatch {
  const parties = creditedParties(r);
  let shown = false;
  for (const p of parties) {
    if (!p.account) continue;
    shown = true;
    for (const e of expected) {
      const acc = compareAccount(p.account, e.account);
      if (acc === "full") return "full-account";
      const name = normalizeName(p.name);
      if (acc === "masked" && name && name === normalizeName(e.name)) return "masked-account-and-name";
    }
  }
  return shown ? "none" : "not-shown";
}
