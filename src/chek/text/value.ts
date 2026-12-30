/** Single values, as banks write them. */
import type { Raw } from "../banks/bank";
import type { Fields } from "../types";

/** One line, without invisible characters. */
export const tidy = (text: string) => text.replace(/[\s\p{Cc}\p{Cf}]+/gu, " ").trim();

const NOTHING = /^(?:[-\s]*|null|n\/a)$/i;

export function str(value: unknown, max = 200): string | undefined {
  if (typeof value === "number") return String(value);
  if (typeof value !== "string") return undefined;
  const line = tidy(value.slice(0, max * 4)).slice(0, max);
  return NOTHING.test(line) ? undefined : line;
}

/** The day only, when the time is midnight: then the bank just does not know it. */
export const day = (value: unknown) => str(value)?.replace(/[ T]00:00.*$/, "");

export const first = (...values: unknown[]) => values.map((value) => str(value)).find(Boolean);

const AMOUNT = /^(?:[a-z]{3,4}\s*)?((?:\d{1,15}|\d{1,3}(?:,\d{3}){1,4})(?:\.\d{1,9})?)(?:\s*[a-z]{3,4})?$/i;

/** "ETB 1,250.50" is 1250.5. Anything but one amount above zero is no amount. */
export function money(value: unknown): number | undefined {
  const written = typeof value === "string" && value.length <= 80 ? AMOUNT.exec(value.trim())?.[1] : undefined;
  const amount = written ? Number(written.replaceAll(",", "")) : value;
  return typeof amount === "number" && amount > 0 && amount < Infinity ? amount : undefined;
}

/** The amount a text begins with, when charges and a total follow it. */
export const amountFirst = (text = "") => /^(?:ETB )?[\d,.]+/.exec(text)?.[0];

/** The first and the last 4 characters of an account: enough to recognise it. A mask the bank made is kept. */
export function mask(value: unknown): string | undefined {
  const account = str(value)?.replace(/[\s.+-]/g, "");
  if (!account || /\*|\dx+\d/i.test(account)) return account;
  return account.length > 5 ? account[0] + account.slice(1, -4).replace(/./g, "*") + account.slice(-4) : "*".repeat(account.length);
}

const PHONE = /(?<!\d)(?:(?:251|0)[ .-]?[79](?:[ .-]?\d){8}|[79]\d{8})(?!\d)/g;

/** The same shape for every bank. The payer's number is shortened, in the note too: nobody needs it whole. */
export function clean(raw: Raw): Fields {
  const unit = str(raw.currency) ?? /[a-z]{3,4}/i.exec(str(raw.amount) ?? "")?.[0] ?? "ETB";
  return {
    reference: str(raw.reference),
    amount: money(raw.amount),
    currency: /^birr$/i.test(unit) ? "ETB" : unit.toUpperCase(),
    date: str(raw.date),
    status: str(raw.status),
    from: { name: str(raw.from), account: mask(raw.fromAccount) },
    to: { name: str(raw.to), account: str(raw.toAccount) },
    note: str(raw.note, 500)?.replace(PHONE, (phone) => mask(phone)!),
    ...(raw.incoming === true && { incoming: true }),
  };
}

type Json = Record<string, unknown>;

export const isObject = (value: unknown): value is Json => value instanceof Object && !Array.isArray(value);

export const obj = (value: unknown): Json => (isObject(value) ? value : {});

export function json(body: Buffer): unknown {
  try {
    return JSON.parse(String(body));
  } catch {
    return undefined;
  }
}
