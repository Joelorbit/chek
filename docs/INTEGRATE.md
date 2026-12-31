# Verify payments in your project

Your customer pays, then sends you proof: a link, a reference, the bank SMS or a screenshot. Your project hands it to Check, and delivers when Check says `paid`. It works the same in a Telegram bot, a web shop or an app, in any language.

```
customer pays ─ sends proof to your project ─ your server asks Check ─ Check asks the bank
                                                     │
                                              paid: true ─ deliver
```

## 1. Remember two things

Your project keeps its orders. Add one UNIQUE column, and one receipt can never pay twice:

```sql
ALTER TABLE orders ADD COLUMN receipt_id TEXT;
CREATE UNIQUE INDEX one_receipt_one_order ON orders (receipt_id);
```

## 2. Ask

Copy [`client/check.ts`](../client/check.ts) into your project. It is one file and needs nothing else.

```ts
const check = createCheck({ url: "https://check.pro.et", key: process.env.CHECK_KEY });

export async function pay(orderId: number, proof: { receipt?: string; image?: Uint8Array }) {
  const order = await db.order(orderId); // the price and the time come from you, never from the customer

  const answer = await check({
    ...proof,
    order: { amount: order.amount, after: order.createdAt, to: { name: "Your Name", account: "251911000042" } },
  });
  if (!answer.paid) return answer;

  // One statement decides, even when the same receipt arrives twice at once.
  const won = await db.run("UPDATE orders SET paid = 1, receipt_id = ? WHERE id = ? AND paid = 0", [answer.receiptId, orderId]);
  // A UNIQUE error here means the receipt already paid for another order. Say so, and do not deliver.
  if (won.changes === 1) await deliver(order);
  return answer;
}
```

Other languages: `POST /api/verify` with JSON, as in the [docs](https://check.pro.et/docs).

## 3. Answer the customer

| Check says | Do this |
| --- | --- |
| `paid: true` | Deliver. If `beta` is also true, look at your account first: few real receipts of that bank have been read so far. |
| `field: "bank"`, `"account"` or `"phone"` | Ask the customer for it, then send the same proof again with it. For `bank`, offer `choices`. A link, a QR or the whole SMS already has it inside, so ask customers for one of those. |
| `verified: true, paid: false` | A real receipt, but it does not pay for this order. `problems` says why, such as `wrong_amount`. Tell a person. |
| `problems` is only `["time_not_shown"]` | Paid on the day of the order, but this bank prints no hour. Decide once for your project whether that is enough. |
| `code: "unreachable"` or `"tooMany"` | Not a no. Keep the order open and try again later. |
| anything else | Not confirmed. Show `error`. |

For a screenshot, `read` is what was found in it. Show it, so the customer can correct a misread letter.

Some banks leave something out of every receipt. [/api/banks](https://check.pro.et/api/banks) says what each one `lacks`: with those, a person has to look.

## In Telegram

In any bot library, the message is the proof:

```ts
bot.on("message:text", (ctx) => pay(orderOf(ctx.from.id), { receipt: ctx.message.text }));
bot.on("message:photo", async (ctx) => pay(orderOf(ctx.from.id), { image: await download(ctx) }));
```

Find the order by the sender's Telegram id, and take receipts only in private chats: in a group, somebody else could use them first.

## Your private access

The site is open to everyone at 30 checks and 6 screenshots a minute. On your own copy, set:

| Setting | Effect |
| --- | --- |
| `CHECK_KEY` | Secrets for your projects, comma separated, 32 characters or more. Each gets 600 checks a minute. |
| `CHECK_PRIVATE=1` | Requests without a key are refused, including those of the page. |

Make a key with `openssl rand -hex 32`, one for each project, so you can remove one without touching the others. There are no accounts and no database.

## What stays your job

A receipt says that somebody paid you, not who. If customer A shows a receipt to customer B, and B ordered the same thing before A paid, B can use it first. Giving every open order its own amount, such as 450.37, prevents that.

Before you rely on a bank, pay yourself a few birr with it and check that receipt.
