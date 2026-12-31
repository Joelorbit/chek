/** The browser's side of POST /api/verify, and how its answers are said to a person. */
import type { Bank } from "@/check/banks/bank";
import { parseBankDate } from "@/check/order/date";
import type { Receipt, Refusal } from "@/check/types";

export type No = Omit<Refusal, "code"> & { code: Refusal["code"] | "offline" };
export type Answer = Receipt | No;

export interface Question {
  receipt: string;
  /** It was read out of a picture, so a letter may be wrong. */
  picture?: true;
  bank?: string;
  account?: string;
  phone?: string;
}

export interface Said {
  answer: Answer;
  at: number;
}
export const said = (answer: Answer): Said => ({ answer, at: Date.now() });

export async function ask(question: Question): Promise<Said> {
  const answer = await fetch("/api/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(question),
    signal: AbortSignal.timeout(65_000),
  }).then((res) => res.json()).catch(() => null);
  return said(typeof answer?.verified === "boolean" ? answer : { verified: false, paid: false, code: "offline", error: "No answer came. Check your connection and try again." });
}

export interface Verdict {
  word: string;
  tone: "good" | "bad" | "unsure";
}

const NOS: Partial<Record<No["code"], Verdict>> = {
  notFound: { word: "Not found", tone: "bad" },
  notPaid: { word: "Not paid", tone: "bad" },
  mismatch: { word: "No match", tone: "bad" },
  wrongLink: { word: "Wrong link", tone: "bad" },
  unreadable: { word: "Not sure", tone: "unsure" },
  unconfirmed: { word: "Not sure", tone: "unsure" },
};

/** One word for every answer. Only what the bank confirmed gets the good one. */
export const verdictOf = (a: Answer): Verdict => (a.verified ? { word: "Real", tone: "good" } : NOS[a.code] ?? { word: "No answer", tone: "unsure" });

export const birr = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const HOUR = 3_600_000;
/** Ethiopia is three hours ahead of UTC all year. */
const local = (ms: number) => new Date(ms + 3 * HOUR);
const dayNumber = (ms: number) => Math.floor(local(ms).getTime() / (24 * HOUR));

/** "Today at 14:05" or "3 days ago, 28 Dec at 14:05". Old is anything before today: a customer who just paid has a receipt from today. */
export function whenPaid(printed: string | undefined, dates: Bank["dates"], now: number): { text: string; old: boolean } {
  const paid = parseBankDate(printed, dates);
  if (!paid) return { text: printed ?? "The receipt shows no date", old: true };
  const days = dayNumber(now) - dayNumber(paid.start);
  const date = local(paid.start).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", ...(days > 300 && { year: "numeric" }) });
  const time = paid.end - paid.start < HOUR ? ` at ${local(paid.start).toISOString().slice(11, 16)}` : "";
  const day = days === 0 ? "Today" : days === 1 ? "Yesterday" : days > 1 ? `${days} days ago, ${date}` : date;
  return { text: day + time + (days < 0 ? ", in the future" : ""), old: days !== 0 };
}
