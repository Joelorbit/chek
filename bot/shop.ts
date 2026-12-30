/** What the bot says and does. Change this file for your own bot. */
import type { Answer } from "../src/kit/chek.ts";
import type { Details, Order, Payments, Result } from "../src/kit/payments.ts";
import type { Telegram, Update } from "../src/kit/telegram.ts";
import { referenceInText } from "../src/kit/text.ts";

export const ITEMS = [
  { id: "small", name: "Small pack", price: 100 },
  { id: "big", name: "Big pack", price: 450 },
];

/** Put the real delivery here. It runs only after the money is confirmed. It may run twice after a crash. */
async function deliver(order: Order, say: (text: string) => Promise<unknown>) {
  await say(`Paid. Thank you! Here is your ${order.item}. Order ${order.id}.`);
}

const WHY: Record<string, string> = {
  wrong_amount: "the amount is not the amount of your order",
  wrong_currency: "it is not in birr",
  wrong_receiver: "the money went to another account",
  receiver_not_shown: "the bank does not show who received it",
  status_not_final: "the payment is not finished yet",
  too_old: "it was paid before you made this order",
  date_in_future: "its date is wrong",
  date_unreadable: "its date could not be read",
  suspicious_note: "its text looks changed",
  no_bank_reference: "the bank printed no reference",
};

interface Shop {
  telegram: Pick<Telegram, "send" | "answerButton" | "photo">;
  payments: Payments;
  /** The only person who may approve. */
  owner: number;
  payTo: { bank: string; name: string; account: string }[];
  readPhoto: (photo: Buffer) => Promise<{ receipt: string; from: "qr" | "text" } | null>;
}

export function createShop({ telegram, payments, owner, payTo, readPhoto }: Shop) {
  /** The receipt a customer already sent, while chek waits for the bank, account or phone. */
  const waiting = new Map<number, Details & { field: "bank" | "account" | "phone" }>();

  const showItems = (chat: number) =>
    telegram.send(chat, "What would you like?", ITEMS.map((i) => [{ text: `${i.name}, ${i.price} birr`, callback_data: `buy:${i.id}` }]));

  const howToPay = (o: Order) =>
    [`Order ${o.id}: ${o.item}`, "", `Send exactly ${o.amount.toFixed(2)} birr to one of these:`, ...payTo.map((p) => `${p.bank}: ${p.account} (${p.name})`), "", "Then send me the receipt link, its reference, or a screenshot. /cancel stops the order."].join("\n");

  async function finish(order: Order) {
    await deliver(order, (text) => telegram.send(order.user, text));
    payments.done(order.id);
  }

  const forOwner = (order: Order, a: Answer) =>
    [`Order ${order.id}: ${order.item}, ${order.amount.toFixed(2)} birr`, `Receipt: ${a.amount ?? "?"} ${a.currency ?? ""} from ${a.senderName ?? "?"} to ${a.receiverName ?? "?"}, ${a.date ?? "no date"}`, a.reference ?? "", a.bankPage ?? ""].filter(Boolean).join("\n");

  async function check(user: number, details: Details) {
    await telegram.send(user, "Asking the bank. This can take a few seconds.");
    const r = await payments.submit(String(user), details);
    waiting.delete(user);
    await reply(user, details, r);
  }

  async function reply(user: number, details: Details, r: Result) {
    switch (r.state) {
      case "paid":
        return finish(r.order);
      case "review":
        await telegram.send(owner, `Please check this one yourself.\n${forOwner(r.order, r.answer)}`, [[{ text: "Money arrived", callback_data: `ok:${r.order.id}` }, { text: "It did not", callback_data: `no:${r.order.id}` }]]);
        return telegram.send(user, "The bank confirmed it. A person takes one last look, then you get your order.");
      case "ask": {
        const { receipt, bank, account, phone } = details;
        waiting.set(user, { receipt, bank, account, phone, field: r.field });
        const buttons = r.field === "bank" ? pairs((r.answer.choices ?? []).map((c) => ({ text: c, callback_data: `bank:${c}` }))) : undefined;
        return telegram.send(user, r.answer.error ?? "One more thing is needed.", buttons);
      }
      case "refused": {
        const { verified, problems, error } = r.answer;
        if (!verified) return telegram.send(user, `Not confirmed. ${error ?? ""}`.trim());
        await telegram.send(owner, `A real receipt that does not fit its order (${problems.join(", ")}).\n${forOwner(r.order, r.answer)}`);
        return telegram.send(user, `The receipt is real, but ${problems.map((p) => WHY[p] ?? p).join(", and ")}. The seller has been told.`);
      }
      case "later":
        return telegram.send(user, "The bank is not answering right now. Your order stays open: send the receipt again in a few minutes.");
      case "used":
        return telegram.send(user, "This receipt was already used for an order.");
      case "slow-down":
        return telegram.send(user, "That is a lot of tries. Wait ten minutes, then send the receipt again.");
      case "no-order":
        return showItems(user);
    }
  }

  async function button(user: number, data: string) {
    const [what, value = ""] = data.split(":");
    if (what === "buy") {
      const item = ITEMS.find((i) => i.id === value);
      if (item) return telegram.send(user, howToPay(payments.open(String(user), item.name, item.price)));
    }
    if (what === "bank") {
      const asked = waiting.get(user);
      if (asked?.field === "bank") return check(user, { ...asked, bank: value });
    }
    if ((what === "ok" || what === "no") && user === owner) {
      const id = Number(value);
      if (what === "ok") {
        const order = payments.approve(id);
        if (order) await finish(order);
        return telegram.send(owner, order ? `Order ${id} delivered.` : `Order ${id} was already handled.`);
      }
      const order = payments.reject(id);
      if (order) await telegram.send(order.user, `The seller did not find the money for order ${id}. Write to them with your receipt.`);
      return telegram.send(owner, order ? `Order ${id} refused.` : `Order ${id} was already handled.`);
    }
  }

  return {
    async start() {
      for (const order of payments.undelivered()) await finish(order);
    },

    async handle(u: Update) {
      if (u.callback_query) {
        const { id, from, data } = u.callback_query;
        await telegram.answerButton(id).catch(() => {});
        await button(from.id, data ?? "");
        return;
      }
      const m = u.message;
      // Private chats only: in a group, everybody could take a receipt.
      if (!m?.from || m.chat.type !== "private") return;
      const user = m.from.id;
      const text = (m.text ?? m.caption ?? "").trim().slice(0, 4096);

      if (text === "/cancel") {
        waiting.delete(user);
        await telegram.send(user, payments.cancel(String(user)) ? "Order cancelled. If you already paid, write to the seller." : "You have no open order.");
        return;
      }
      const order = payments.current(String(user));
      if (!order) { await showItems(user); return; }
      if (text.startsWith("/")) { await telegram.send(user, howToPay(order)); return; }

      if (m.photo?.length) {
        const found = await readPhoto(await telegram.photo(m.photo)).catch(() => null);
        if (!found) { await telegram.send(user, "I could not read a receipt in this picture. Send the receipt link or its reference."); return; }
        if (found.from === "text") await telegram.send(user, `I read ${found.receipt} in the picture. If that is not right, send it as text.`);
        await check(user, { receipt: found.receipt });
        return;
      }
      if (!text) { await telegram.send(user, "Send the receipt link, its reference, or a screenshot."); return; }

      const asked = waiting.get(user);
      if (asked && asked.field !== "bank" && /^[+\d\s-]+$/.test(text)) return check(user, { ...asked, [asked.field]: text });
      // People paste the whole bank message: take the link or reference out of it.
      await check(user, { receipt: /\s/.test(text) ? (referenceInText(text) ?? text) : text });
    },
  };
}

function pairs<T>(list: T[]): T[][] {
  return Array.from({ length: Math.ceil(list.length / 2) }, (_, i) => list.slice(i * 2, i * 2 + 2));
}
