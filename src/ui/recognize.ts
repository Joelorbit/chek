/** A first look at what was typed, so the page can show the bank at once. The server looks again, and only it decides. */
import { on, type Bank } from "@/check/banks/bank";
import { fits, linksIn, whose, type Signs } from "@/check/input/text";

export interface Need {
  digits?: number;
  of?: "payer" | "receiver";
  phone?: true;
}

/** What the page knows about a bank. */
export interface Card extends Signs, Pick<Bank, "example" | "dates" | "ethiopiaOnly"> {
  forms: ({ ref: string } & Need)[];
}

export const cardOf = ({ id, name, short, example, dates, ethiopiaOnly, sites, guess, whole, sources }: Bank): Card => ({
  id, name, short, example, dates, ethiopiaOnly, sites,
  guess: guess?.source,
  whole: whole?.source,
  forms: sources.map(({ ref, account, phone }) => ({ ref: ref.source, ...account, phone })),
});

export interface Look {
  banks: Card[];
  /** Whether the server can ask somebody with nothing but this. */
  enough: boolean;
  need?: Need;
}

export function lookAt(text: string, banks: Card[], picked?: string): Look {
  const links = linksIn(text);
  const bySite = banks.filter(({ sites }) => links.some((url) => on(url, ...sites)));
  const byFolder = bySite.filter(({ guess }) => links.some((url) => fits(guess, url.pathname.slice(1)))); // eBirr and KAAFI share a site
  if (bySite.length) return { banks: byFolder.length ? byFolder : bySite, enough: true };

  const { ref = "", banks: likely } = whose(text, banks, picked);
  const [first, ...others] = likely.map((bank): Need | undefined => (fits(bank.whole, ref) ? {} : bank.forms.find((form) => fits(form.ref, ref))));
  const enough = !!first && !first.digits && !first.phone && (!others.length || /[a-z]/i.test(ref));
  return { banks: likely, enough, need: enough || others.length ? undefined : first };
}
