/**
 * Check for your own project. Copy this file: it needs nothing else.
 *
 *   const check = createCheck({ url: "https://check.pro.et", key: process.env.CHECK_KEY });
 *   const answer = await check({ receipt, order });
 *   if (answer.paid) ...            // then store answer.receiptId as UNIQUE
 *
 * Only for servers. It never throws: every kind of trouble is `paid: false`.
 */
export interface Order {
  /** Birr. */
  amount: number;
  /** When the order was made. Older payments are refused. */
  after: Date;
  /** Your accounts: the name as the bank prints it, and the full number. */
  to: { name: string; account: string } | { name: string; account: string }[];
}

export interface Question {
  /** What the customer sent: a link, a reference, QR text or the whole bank SMS. */
  receipt?: string;
  /** Or their screenshot, JPEG or PNG, 3 MB at most. */
  image?: Uint8Array;
  order: Order;
  bank?: string;
  account?: string;
  phone?: string;
}

export interface Party {
  name?: string;
  account?: string;
}

export interface Answer {
  /** The bank confirmed it and it pays for this order. */
  paid: boolean;
  /** The receipt is real. It may still be for something else. */
  verified: boolean;
  problems: string[];
  /** One per bank transaction. */
  receiptId?: string;

  /** The bank's id, its name, and where a person can look. */
  bank?: string;
  bankName?: string;
  bankPage?: string;
  /** Few real receipts of this bank have been read so far: look yourself. */
  beta?: boolean;
  reference?: string;
  amount?: number;
  currency?: string;
  date?: string;
  from?: Party;
  to?: Party;
  /** What the payer wrote. Never decide anything by it. */
  note?: string;

  /** Why there is no receipt. `unreachable` is not a no: ask again later. */
  code?: string;
  error?: string;
  /** What is still needed from the customer. */
  field?: "receipt" | "bank" | "account" | "phone" | "order";
  choices?: string[];
  /** What was found in the screenshot. Show it, so the customer can correct it. */
  read?: { receipt: string; from: "qr" | "text" };
}

const isLocal = (host: string) => host === "localhost" || host === "127.0.0.1" || host === "[::1]";

export function createCheck({ url, key, timeoutMs = 70_000 }: { url: string; key?: string; timeoutMs?: number }) {
  const base = new URL(url);
  if (base.protocol !== "https:" && !isLocal(base.hostname)) throw new Error("Check must be reached over https.");
  const endpoint = new URL("/api/verify", base);
  const trouble = (error: string): Answer => ({ paid: false, verified: false, problems: ["not_verified"], code: "unreachable", error });

  const headers: Record<string, string> = { "Content-Type": "application/json", ...(key && { Authorization: `Bearer ${key}` }) };

  return async function check({ order, image, ...proof }: Question): Promise<Answer> {
    try {
      const question = { ...proof, image: image && Buffer.from(image).toString("base64"), order: { ...order, after: order.after.toISOString() } };
      const res = await fetch(endpoint, { method: "POST", headers, body: JSON.stringify(question), redirect: "error", signal: AbortSignal.timeout(timeoutMs) });
      const said = (await res.json()) as Answer | null;
      if (typeof said?.verified !== "boolean") return trouble("Check sent something that is not an answer.");
      const receiptId = typeof said.receiptId === "string" ? said.receiptId : "";
      return {
        ...said,
        paid: res.ok && said.verified && said.paid === true && receiptId !== "",
        problems: Array.isArray(said.problems) ? said.problems : [],
        receiptId: receiptId || undefined,
      };
    } catch {
      return trouble("Check did not answer.");
    }
  };
}

export type Check = ReturnType<typeof createCheck>;
