/** A first look at what was typed, so the page can show the bank at once. The server looks again, and only it decides. */
import type { Bank } from "@/check/banks/bank";
import { linksIn, referenceIn } from "@/check/input/text";

/** What the page knows about a bank. Patterns travel as text. */
export interface Card extends Pick<Bank, "id" | "short" | "example" | "dates" | "sites"> {
  guess?: string;
  whole?: string;
  forms: ({ ref: string } & Need)[];
}

export interface Need {
  digits?: number;
  of?: "payer" | "receiver";
  phone?: true;
}

export const cardOf = ({ id, short, example, dates, sites, guess, whole, sources }: Bank): Card => ({
  id, short, example, dates, sites,
  guess: guess?.source,
  whole: whole?.source,
  forms: sources.map(({ ref, account, phone }) => ({ ref: ref.source, ...account, phone })),
});

const hostOf = (link: string) => {
  try {
    return new URL(link).hostname;
  } catch {
    return "";
  }
};
const fits = (pattern: string | undefined, text: string) => !!pattern && new RegExp(pattern, "i").test(text);

export interface Look {
  banks: Card[];
  /** Whether the bank can be asked with nothing but this. */
  enough: boolean;
  need?: Need;
}

export function lookAt(text: string, banks: Card[], picked?: string): Look {
  const hosts = linksIn(text).map(hostOf);
  const bySite = banks.filter(({ sites }) => hosts.some((host) => sites.some((site) => host === site || host.endsWith(`.${site}`))));
  if (bySite.length) return { banks: bySite, enough: true };

  const ref = (/\s/.test(text.trim()) && referenceIn(text)) || text.replace(/\s/g, "");
  const byCode = banks.filter((bank) => fits(bank.whole, ref));
  if (byCode.length) return { banks: byCode, enough: true };

  const likely = banks.filter((bank) => (picked ? bank.id === picked : fits(bank.guess, ref)));
  const form = likely.length === 1 ? likely[0].forms.find((form) => fits(form.ref, ref)) : undefined;
  const need = form?.digits || form?.phone ? form : undefined;
  return { banks: likely, enough: !!form && !need, need };
}
