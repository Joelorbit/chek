# Get paid in your Telegram bot

A customer orders, pays by Telebirr or bank, and sends the receipt to your bot. The bot asks chek, chek asks the bank, and only then is the order delivered.

## Try the shop bot

1. In Telegram, open [@BotFather](https://t.me/BotFather), send `/newbot`, and copy the token.
2. Find your own Telegram id, a number. [@userinfobot](https://t.me/userinfobot) shows it.
3. Make a file named `.env` in this folder:

   ```sh
   BOT_TOKEN=123456:from-botfather
   BOT_OWNER=your-id
   PAY_TO=Telebirr|Abebe Kebede|251911000042;CBE|Abebe Kebede|1000123456789
   CHEK_URL=https://sheesh.pro.et
   CHEK_BOT_KEY=your-key
   ```

   `PAY_TO` is bank, name as the bank prints it, and full number. The key is optional: see [the private side](#the-private-side).
4. Start it with Node 24:

   ```sh
   npm install
   npm run bot
   ```

It needs no public address, so it can run at home, next to your relay. Items, prices, texts and delivery are in [`bot/shop.ts`](../bot/shop.ts).

## Use it in your own bot

Copy the files you need from [`src/kit`](../src/kit). They do not depend on the rest of chek.

| File | What it does |
| --- | --- |
| `chek.ts` | Asks chek. No dependencies. |
| `payments.ts` | Orders and used receipts in one SQLite file. No dependencies. |
| `photo.ts`, `text.ts` | Finds the receipt in a photo (QR first, then text). Needs `jsqr`, `jpeg-js` and `tesseract.js`. |
| `telegram.ts` | The few Telegram calls the shop bot uses. Skip it if you use grammY or Telegraf. |

With grammY, for example:

```ts
const chek = createChek({ url: "https://sheesh.pro.et", key: process.env.CHEK_BOT_KEY });
const shop = createPayments({ file: "shop.db", chek, to: [{ name: "Abebe Kebede", account: "251911000042" }] });

bot.command("buy", (ctx) => {
  const order = shop.open(String(ctx.from.id), "Course", 1250); // the price comes from your code
  return ctx.reply(`Send exactly ${order.amount} birr, then send me the receipt.`);
});

bot.on("message:text", async (ctx) => {
  const r = await shop.submit(String(ctx.from.id), { receipt: ctx.message.text });
  if (r.state === "paid") {
    await deliver(r.order);
    shop.done(r.order.id);
  }
});
```

`submit` answers with one of these:

| state | Do this |
| --- | --- |
| `paid` | Deliver, then `done(order.id)`. After a crash, `undelivered()` lists what is left. |
| `review` | Everything fits, but the bank is new to chek. Look at your account, then `approve` or `reject`. |
| `ask` | Ask the customer for `field` (bank, account or phone) and submit the same receipt again with it. |
| `later` | The bank or chek did not answer. The order stays open. |
| `refused` | Not a payment for this order. `answer` says why. |
| `used` | This receipt already paid for an order. |
| `slow-down`, `no-order` | Too many tries, or nothing to pay for. |

## The private side

The code and the public site are open. Your own access is not.

| Setting | Where | Effect |
| --- | --- | --- |
| `CHEK_KEY` | chek | Secrets for your projects, comma separated. Each gets 600 checks a minute instead of 30. |
| `CHEK_PRIVATE=1` | chek | Only requests with a key are answered. |
| `CHEK_BOT_KEY` | bot | The key the bot sends. |

Make a key with `openssl rand -hex 32`, one for each project, so you can remove one without touching the others. There are no accounts and no database: a key is a line in your settings. Shorter keys than 32 characters are ignored.

## What protects your money

- The bank decides, never the picture or the text the customer sent.
- One receipt pays once. The database refuses the second, even at the same moment.
- An order belongs to one Telegram user. Prices come from your code, never from a button.
- Only payments made after the order count, for the exact amount, to your account.
- Real money that does not fit an order is reported to you.
- Groups are ignored, so nobody can take a receipt out of a group chat.

What it cannot stop: if customer A shows their receipt to customer B, and B ordered the same thing before A paid, B can use it first. Turn on `uniqueCents` in `createPayments` to give every open order its own amount, such as 450.37. Then no other open order fits.

Keep `.env` and `shop.db` private and back up `shop.db`: it is the list of used receipts. If the bot token leaks, send `/revoke` to BotFather.
