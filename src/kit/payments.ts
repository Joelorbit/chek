/**
 * Orders that get paid by receipt, for a bot or a shop. One SQLite file, no server.
 *
 *   const shop = createPayments({ file: "shop.db", chek, to: [{ name, account }] });
 *   const order = shop.open(userId, "Course", 1250);
 *   const result = await shop.submit(userId, { receipt });
 *
 * What it guarantees: a receipt pays for one order, once, even when two people
 * send it at the same moment, and an order can only be paid by its own user.
 */
import { DatabaseSync } from "node:sqlite";
import type { Answer, Chek } from "./chek.ts";

export interface Order {
  id: number;
  user: string;
  item: string;
  /** Birr. */
  amount: number;
  createdAt: Date;
  state: "open" | "review" | "paid" | "done" | "cancelled";
}

export type Result =
  /** Deliver, then call done(order.id). */
  | { state: "paid"; order: Order; answer: Answer }
  /** Everything fits, but the bank is new to chek: a person has to approve(order.id). */
  | { state: "review"; order: Order; answer: Answer }
  /** chek needs one more thing from the customer: send the same receipt again with it. */
  | { state: "ask"; field: "bank" | "account" | "phone"; answer: Answer }
  /** Nobody could be asked. Not a no. */
  | { state: "later"; answer: Answer }
  | { state: "refused"; order: Order; answer: Answer }
  | { state: "used" }
  | { state: "slow-down" }
  | { state: "no-order" };

export interface Details {
  receipt: string;
  bank?: string;
  account?: string;
  phone?: string;
}

interface Options {
  file: string;
  chek: Chek;
  to: { name: string; account: string }[];
  /** Give every open order its own cents (1250.37), so a receipt for one open order never fits another. */
  uniqueCents?: boolean;
  /** Tries per user in ten minutes. */
  tries?: number;
}

const WINDOW_MS = 10 * 60_000;

export function createPayments({ file, chek, to, uniqueCents = false, tries = 10 }: Options) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT NOT NULL, item TEXT NOT NULL,
      cents INTEGER NOT NULL CHECK (cents > 0), created_at INTEGER NOT NULL,
      state TEXT NOT NULL DEFAULT 'open', receipt_id TEXT UNIQUE
    ) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS one_open_order ON orders (user) WHERE state = 'open';
  `);
  const recent = new Map<string, number[]>();

  const find = (where: string, ...values: (string | number)[]): Order[] =>
    db.prepare(`SELECT * FROM orders WHERE ${where} ORDER BY id`).all(...values).map((r) => ({
      id: Number(r.id), user: String(r.user), item: String(r.item), amount: Number(r.cents) / 100, createdAt: new Date(Number(r.created_at)), state: r.state as Order["state"],
    }));
  const current = (user: string): Order | undefined => find("user = ? AND state = 'open'", user)[0];
  const move = (id: number, from: string, state: Order["state"]) => db.prepare("UPDATE orders SET state = ? WHERE id = ? AND state = ?").run(state, id, from).changes === 1;

  function open(user: string, item: string, amount: number): Order {
    const existing = current(user);
    if (existing) return existing;
    let cents = Math.round(amount * 100);
    if (uniqueCents) {
      const taken = new Set(find("state = 'open'").map((o) => Math.round(o.amount * 100)));
      const free = Array.from({ length: 99 }, (_, i) => cents + i + 1).filter((c) => !taken.has(c));
      if (!free.length) throw new Error("Too many open orders at this price.");
      cents = free[Math.floor(Math.random() * free.length)];
    }
    db.prepare("INSERT INTO orders (user, item, cents, created_at) VALUES (?, ?, ?, ?)").run(user, item, cents, Date.now());
    return current(user)!;
  }

  function tooFast(user: string): boolean {
    const now = Date.now();
    for (const [u, times] of recent) if (now - times.at(-1)! > WINDOW_MS) recent.delete(u);
    const times = (recent.get(user) ?? []).filter((t) => now - t < WINDOW_MS);
    if (times.length >= tries) return true;
    recent.set(user, [...times, now]);
    return false;
  }

  async function submit(user: string, details: Details): Promise<Result> {
    const order = current(user);
    if (!order) return { state: "no-order" };
    if (tooFast(user)) return { state: "slow-down" };

    const answer = await chek({ ...details, order: { amount: order.amount, after: order.createdAt, to } });
    const { field } = answer;
    if (field === "bank" || field === "account" || field === "phone") return { state: "ask", field, answer };
    if (!answer.paid || !answer.receiptId) {
      return ["unreachable", "tooMany", "denied", "internal"].includes(answer.code ?? "") ? { state: "later", answer } : { state: "refused", order, answer };
    }

    const state = answer.beta ? "review" : "paid";
    try {
      // One statement, so two people cannot both win: the UNIQUE receipt_id decides.
      const { changes } = db.prepare("UPDATE orders SET state = ?, receipt_id = ? WHERE id = ? AND state = 'open'").run(state, answer.receiptId, order.id);
      if (changes !== 1) return { state: "no-order" };
    } catch (e) {
      if (e instanceof Error && /UNIQUE/.test(e.message)) return { state: "used" };
      throw e;
    }
    return { state, order: { ...order, state }, answer };
  }

  return {
    open,
    current,
    submit,
    cancel: (user: string) => { const o = current(user); return !!o && move(o.id, "open", "cancelled"); },
    /** Paid but not marked done: deliver these again after a crash. */
    undelivered: () => find("state = 'paid'"),
    done: (id: number) => move(id, "paid", "done"),
    /** For the owner only. The receipt stays used either way. */
    approve: (id: number): Order | undefined => (move(id, "review", "paid") ? find("id = ?", id)[0] : undefined),
    reject: (id: number): Order | undefined => (move(id, "review", "cancelled") ? find("id = ?", id)[0] : undefined),
    close: () => db.close(),
  };
}

export type Payments = ReturnType<typeof createPayments>;
