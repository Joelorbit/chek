/** Did the money go to one of these accounts? */
import type { Party } from "../types";

export interface Payee {
  name: string;
  account: string;
}

/** Letter case, spacing and titles do not make it another person. */
export const plainName = (name = "") =>
  name.normalize("NFKC").toUpperCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/^(?:MR|MRS|MS|DR|ATO|WRO|WZRO|WRT|W RO|W RT) /, "");

/** Digits only, and a phone number always as 2519XXXXXXXX. */
export const plainAccount = (account: string) =>
  account.replace(/[\s+.-]/g, "").replace(/^0?([79]\d{8})$/, "251$1");

/** How a printed account compares. A mask must leave enough to tell accounts apart: 5 digits, and among them the last 3. */
export function compareAccount(printed: string, mine: string): "same" | "fits" | "other" | "hidden" {
  const shown = printed.replace(/[\s+.-]/g, "");
  const want = plainAccount(mine);
  if (/^\d+$/.test(shown)) return plainAccount(shown) === want ? "same" : "other";
  const [, head, tail] = /^(\d*)[*xX]+(\d*)$/.exec(shown) ?? [];
  if (tail === undefined || tail.length < 3 || head.length + tail.length < 5) return "hidden";
  const written = [want, want.replace(/^251(?=[79]\d{8}$)/, "0"), want.replace(/^251(?=[79]\d{8}$)/, "")];
  return written.some((w) => w.length > head.length + tail.length && w.startsWith(head) && w.endsWith(tail)) ? "fits" : "other";
}

/** A masked account can fit two people, so then the name must match too. */
export function matchReceiver(printed: Party, payees: Payee[]): "mine" | "other" | "hidden" {
  const seen = payees.map(({ name, account }) => {
    const match = compareAccount(printed.account ?? "", account);
    return match === "fits" ? (printed.name && plainName(printed.name) === plainName(name) ? "same" : "other") : match;
  });
  return seen.includes("same") ? "mine" : seen.includes("hidden") ? "hidden" : "other";
}
