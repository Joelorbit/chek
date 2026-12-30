/** A shop bot that gets paid by bank receipt. Set it up with docs/TELEGRAM.md, then: npm run bot */
import path from "node:path";
import { createChek } from "../src/kit/chek.ts";
import { createPayments } from "../src/kit/payments.ts";
import { receiptInPhoto } from "../src/kit/photo.ts";
import { createTelegram } from "../src/kit/telegram.ts";
import { createShop } from "./shop.ts";

function need(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is missing. See docs/TELEGRAM.md.`);
  return value;
}

const payTo = need("PAY_TO").split(";").filter((l) => l.trim()).map((line) => {
  const [bank, name, account] = line.split("|").map((p) => p.trim());
  if (!bank || !name || !/^\+?\d{6,24}$/.test(account ?? "")) throw new Error("PAY_TO must look like: Telebirr|Abebe Kebede|251911000042;CBE|Abebe Kebede|1000123456789");
  return { bank, name, account };
});
const owner = Number(need("BOT_OWNER"));
if (!Number.isSafeInteger(owner) || owner <= 0) throw new Error("BOT_OWNER must be your own Telegram id, a number.");

const telegram = createTelegram(need("BOT_TOKEN"), process.env.TELEGRAM_API || undefined);
const payments = createPayments({
  file: process.env.SHOP_DB ?? "shop.db",
  chek: createChek({ url: process.env.CHEK_URL ?? "https://sheesh.pro.et", key: process.env.CHEK_BOT_KEY || undefined }),
  to: payTo.map(({ name, account }) => ({ name, account })),
});
const langPath = path.join(import.meta.dirname, "../public");
const shop = createShop({ telegram, payments, owner, payTo, readPhoto: (photo) => receiptInPhoto(photo, { langPath }) });

const stop = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => stop.abort());

await shop.start();
console.log("The bot is running.");
await telegram.poll((u) => shop.handle(u), stop.signal);
payments.close();
