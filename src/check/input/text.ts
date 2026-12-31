/** Finds links and references in the text of a message or a screenshot. The page and the server read with the same eyes. */
import { on, type Bank } from "../banks/bank";

/** Ends where the next sentence begins, also when no space is between them: ".../receipt/DLV0SAMPLE.Thank you". */
const LINK = /(?<![\w.@-])(?:[Hh][Tt][Tt][Pp][Ss]?:\/\/)?(?:[\w-]+\.)+[A-Za-z]{2,}(?::\d+)?[/?#](?:(?![.,;!][A-Z][a-z])[!#-&(-;=?-~])+/g;

/** "Ref No. X", "transaction number is X", "TxnID: X", and in Amharic "number X". */
const LABEL = /(?:\b(?:ref(?:erence)?|trans(?:action)?|txn|trx|invoice|receipt|order)\s?(?:id|no|number|ref)?\b|ቁጥር)[^A-Za-z0-9]{0,20}(?:is[^A-Za-z0-9]{1,5})?([A-Z0-9-]{8,30}(?:&\d{8})?)\b/gi;
const WORD = /(?<!\w-?)(?!ETB)[A-Z0-9]{10,30}(?:-[A-Z0-9]{6}|&\d{8})?(?![\w-])/g;
const MAX_WORDS = 20;

/** Where in a picture to look for a QR code, as shares of it: left, top, width, height. Banks print theirs low or in the middle. */
export const PARTS = [[0, 0, 1, 1], [0, 0.5, 1, 0.5], [0.3, 0.3, 0.4, 0.4]];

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

/** A long link goes on in the next line of a picture, unless that begins with a word of the next sentence. */
const BROKEN = /\S*(?:https?:|\.et\b|\.com\b)\S*(?:\n+(?![A-Z]?[a-z]{2,}[.,:;!]?(?:\s|$))\S+(?!\S)){1,3}/g;

/** A closing bracket that nothing opened is a J. */
const J = /(?<![([][^()[\]\n]*)(?<=[A-Z0-9/-])[\])]/g;

/** Readers of pictures often take the question mark in a link for a 2 or a bracket. */
const QUESTION = /(?:[^\w\s/]+[?27Z]?|[?27Z])(?=(?:trx|trxNo|refNo|TID|id)=)/g;

/** The text with this many lines of each broken link put together. */
const joined = (text: string, lines: number) =>
  text.replace(BROKEN, (link) => link.split(/\n+/).map((part, i) => (i && i > lines ? `\n${part}` : part)).join("")).replace(QUESTION, "?").replace(J, "J");

/** A gap that a reader saw inside a code: "108 TEIN263650001", "FT26365ABCDE& 00006171". */
const GAP = /(?<=[A-Z0-9]{2}&?) (?=[A-Z0-9&-]+(?:[./\s]|$))/g;

/** What a picture with this text is about: a bank's own link, or else a reference. */
export function receiptIn(text: string, banks: Signs[]): string | undefined {
  const texts = [text, text.replace(GAP, "")];
  const links = texts.flatMap((one) => [3, 2, 1, 0].flatMap((lines) => linksIn(joined(one, lines)))).filter((url) => banks.some(({ sites }) => on(url, ...sites)));
  const parts = links.flatMap((url) => (url.pathname + url.search).split(/[/?=]-?/).map((part) => ({ url, part })));

  // Complete, whatever happened to the rest of the link.
  const whole = parts.find(({ part }) => banks.some((bank) => fits(bank.whole, part)));
  if (whole) return whole.part;
  const likely = parts.find(({ part }) => banks.some((bank) => fits(bank.guess, part)));
  if (likely) return likely.url.href;
  return texts.map((one) => whose(one, banks)).find((seen) => seen.banks.length)?.ref ?? links[0]?.href;
}
