/** Every bank chek reads, from banks.json. */
import data from "./banks.json";
import type { Bank } from "./types";

const all = data as Bank[];
const byId = new Map(all.map((b) => [b.id, b]));

/** `cbe-new` is CBE's newer receipt format, not a bank of its own. */
const ALIASES: Record<string, string> = { "cbe-new": "cbe" };

export const canonicalBankCode = (code: string | null | undefined): string => {
  const id = String(code ?? "").trim().toLowerCase();
  return ALIASES[id] ?? id;
};

export const getBank = (id: string): Bank | undefined => byId.get(id.toLowerCase());
export const getAllBanks = (): Bank[] => all;
/** The banks people can pick. */
export const banks: Bank[] = all.filter((b) => !(b.id in ALIASES));

/** The banks whose reference numbers look like this one. */
export function guessBanks(reference: string): Bank[] {
  return banks.filter((b) => b.refPattern && new RegExp(b.refPattern.source, b.refPattern.flags).test(reference));
}
