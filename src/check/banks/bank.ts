/** One bank, one file: how its receipts are recognised, where they are, and how its answer is read. */
import type { Code } from "../types";
import type { Limits } from "../net/fetch";

export interface Ask {
  ref: string;
  account?: string;
  phone?: string;
  /** Only in Abyssinia's QR: it keeps some receipts under the account that paid. */
  payerAccount?: string;
  amount?: number;
}

type Field = "reference" | "amount" | "currency" | "date" | "status" | "from" | "fromAccount" | "to" | "toAccount" | "note" | "incoming";

/** What the bank wrote, as it wrote it. */
export type Raw = { [F in Field]?: unknown };

export type Read = Raw | Code | [Code, string];

/** One place where a bank keeps receipts. */
export interface Source extends Limits {
  ref: RegExp;
  /** What it needs besides the reference: the end of an account, or the payer's phone. */
  account?: { digits: number; of: "payer" | "receiver" };
  phone?: true;

  host: string;
  path(ask: Ask): string;
  /** The page for people, when another one is read. */
  page?(ask: Ask): string;

  read(body: Buffer, asked: Ask): Read | Promise<Read>;
  /** What an error status means here. Otherwise 404 is "no such receipt" and the rest "no answer". */
  onError?(status: number, body: Buffer): Read | undefined;
  down?: string;
  /** The reference its receipts must print when that is not the one asked for, or false when the two cannot be compared. */
  printed?: false | ((ref: string) => string);
}

export interface Bank {
  id: string;
  name: string;
  short: string;
  /** Few of its real receipts have been read so far. */
  beta?: true;
  ethiopiaOnly?: true;
  /** What its receipts do not print. Without it the answer is never `paid`. */
  lacks?: ("time" | "receiver" | "reference")[];
  example?: string;
  /** What to send, for when a reference does not fit. */
  hint?: string;
  /** How its references usually look, to tell banks apart. */
  guess?: RegExp;
  /** References that are capitals and digits, so "ft26 abc" may be read as "FT26ABC". */
  capitals?: RegExp;
  /** How it prints dates with slashes or dashes. */
  dates?: "dmy" | "mdy";
  sites: string[];
  link(url: URL): Ask | null;
  /** A `ref` and the end of an `account` in one piece: how people copy it out of a link. */
  whole?: RegExp;
  qr?(text: string): Ask | null;
  /** All that fit are asked at once, and a receipt is "not found" only when none of them has it. */
  sources: Source[];
}

/** Letters and digits in one piece: nothing that could change a path. */
export const PLAIN = /^(?!.*\.\.)[A-Za-z0-9][\w.-]{0,63}$/;

export const on = (url: URL, ...sites: string[]) => sites.some((site) => url.hostname === site || url.hostname.endsWith(`.${site}`));

const parts = (url: URL) => url.pathname.split("/").filter(Boolean);

/** Takes "FT26365ABCDE" and "12345" apart. */
export const split = (whole: RegExp | undefined, text: string): Ask | null => {
  const { ref, account } = whole?.exec(text)?.groups ?? {};
  return ref ? { ref, account } : null;
};

export const last = (url: URL): Ask | null => (parts(url).length ? { ref: parts(url).at(-1)! } : null);

/** What follows one of these folders: under(url, "receipt") is "x" in /receipt/x. */
export const under = (url: URL, ...folders: string[]): Ask | null => {
  const [folder, ref] = parts(url);
  return ref && folders.includes(folder.toLowerCase()) ? { ref } : null;
};

export const query = (url: URL, name: string): Ask | null => {
  const ref = url.searchParams.get(name)?.trim();
  return ref ? { ref } : null;
};
