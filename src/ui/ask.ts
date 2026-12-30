/** The browser's side of POST /api/verify. */
export interface Answer {
  verified: boolean;
  bank?: string;
  amount?: number;
  currency?: string;
  date?: string;
  reference?: string;
  senderName?: string;
  receiverName?: string;
  receiverAccount?: string;
  reason?: string;
  sourceUrl?: string;
  decodedOnly?: boolean;
  code?: string;
  error?: string;
  field?: "receipt" | "bank" | "account" | "phone";
  choices?: string[];
  bankPage?: string;
}

export interface Ask {
  receipt: string;
  bank?: string;
  account?: string;
  phone?: string;
}

export async function ask(input: Ask): Promise<Answer> {
  try {
    const res = await fetch("/api/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(65_000),
    });
    return await res.json();
  } catch {
    return { verified: false, code: "offline", error: "chek did not answer. Check your connection and try again." };
  }
}

export const birr = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export interface Stamp {
  word: string;
  tone: "good" | "bad" | "unsure";
}

/** What was typed as the expected amount: a number, undefined when empty, null when it is not an amount. */
export function readAmount(typed: string): number | undefined | null {
  const text = typed.replace(/\b(etb|birr|br)\b\.?/gi, "").replace(/[,\s]/g, "");
  if (!text) return undefined;
  return /^\d+(\.\d{1,2})?$/.test(text) && Number(text) > 0 ? Number(text) : null;
}

/** One stamp for every answer. Only a receipt the bank confirmed gets the good one. */
export function stampFor(a: Answer, expected?: number): Stamp {
  if (a.verified && !a.decodedOnly) {
    if (expected !== undefined && (a.amount !== expected || a.currency !== "ETB")) return { word: "Wrong amount", tone: "bad" };
    return { word: "Real", tone: "good" };
  }
  switch (a.code) {
    case "notFound":
    case "notFound:otherAccount": return { word: "Not found", tone: "bad" };
    case "gate:status": return { word: "Not paid", tone: "bad" };
    case "gate:reference":
    case "qrMismatch": return { word: "No match", tone: "bad" };
    case "unreachable":
    case "offline": return { word: "No answer", tone: "unsure" };
    default: return { word: "Not sure", tone: "unsure" };
  }
}
