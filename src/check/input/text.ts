/** Finds links and references in the text of a message or a screenshot. The page and the server read with the same eyes. */
import { on, type Bank } from "../banks/bank";

/** Ends where the next sentence begins, also when no space is between them: ".../receipt/DLV0SAMPLE.Thank you". */
const LINK = /(?<![\w.@-])(?:[Hh][Tt][Tt][Pp][Ss]?:\/\/)?(?:[\w-]+\.)+[A-Za-z]{2,}(?::\d+)?[/?#](?:(?![.,;!][A-Z][a-z])[!#-&(-;=?-~])+/g;

/** "Ref No. X", "transaction number is X", "TxnID: X", and in Amharic "number X". */
const LABEL = /(?:\b(?:ref(?:erence)?|trans(?:action)?|txn|trx|invoice|receipt|order)\s?(?:id|no|number|ref)?\b|ቁጥር)[^A-Za-z0-9]{0,20}(?:is[^A-Za-z0-9]{1,5})?([A-Z0-9-]{8,30})\b/gi;
const WORD = /(?<![\w-])(?!ETB)[A-Z0-9]{10,30}(?:-[A-Z0-9]{6})?(?![\w-])/g;
const MAX_WORDS = 20;

export function urlOf(link: string): URL | undefined {
  try {
    return new URL(link);
  } catch {
    return undefined;
  }
}

/** Every link with something after its host, also one written without https. */
export const linksIn = (text: string): URL[] =>
  (text.match(LINK) ?? []).flatMap((link) => urlOf(link.replace(/[^\w/+=-]+$/, "").replace(/^(?!https?:)/i, "https://")) ?? []);

/** Words that may be a reference. Only behind a label can it be all letters: elsewhere that is a name. */
function wordsIn(text: string): string[] {
  const labelled = [...text.matchAll(LABEL)].map(([, word]) => word).filter((word) => /\d/.test(word) || word === word.toUpperCase());
  const others = (text.match(WORD) ?? []).filter((word) => /\d/.test(word));
  return [...labelled, ...others].filter((word) => /[A-Z]/i.test(word)).slice(0, MAX_WORDS);
}

/** What it takes to recognise a bank. Patterns travel to the page as text. */
export interface Signs extends Pick<Bank, "id" | "name" | "short" | "sites"> {
  guess?: RegExp | string;
  whole?: RegExp | string;
}

export const fits = (pattern: RegExp | string | undefined, ref: string) => !!pattern && new RegExp(pattern, "i").test(ref);
const names = ({ id, name, short }: Signs, text: string) => new RegExp(`\\b(?:${id}|${name}|${short})\\b`, "i").test(text);

/** The reference in a text, and the banks that write theirs like this. A bank that the message names comes before the others. */
export function whose<B extends Signs>(text: string, all: B[], picked?: string): { ref?: string; banks: B[] } {
  const banks = picked ? all.filter(({ id }) => id === picked) : all;
  const tight = text.replace(/[\s\p{Cf}]/gu, "");
  const plain = tight.replace(/[\p{Pd}\u2212]/gu, "");
  // People read references in groups, "dlv0 samp le". A sentence is not one.
  const typed = tight === text.trim() || (tight.length <= 30 && /\d/.test(tight));
  const words = wordsIn(text);

  for (const ref of [...(typed ? [tight, plain] : []), ...words]) {
    const likely = banks.filter(({ guess, whole }) => fits(whole, ref) || fits(guess, ref));
    const named = likely.filter((bank) => names(bank, text));
    if (likely.length) return { ref, banks: named.length ? named : likely };
  }
  return { ref: words[0] ?? (typed ? plain : undefined), banks: picked ? banks : [] };
}

/** What a picture with this text is about: a bank's own link, or else a reference. */
export function receiptIn(text: string, banks: Signs[]): string | undefined {
  const link = linksIn(text).find((url) => banks.some(({ sites }) => on(url, ...sites)));
  const { ref, banks: likely } = whose(text, banks);
  return link?.href ?? (likely.length ? ref : undefined);
}
