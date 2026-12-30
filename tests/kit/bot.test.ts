import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createShop } from "../../bot/shop";
import { createChek, type Answer, type Chek } from "@/kit/chek";
import { createPayments, type Payments } from "@/kit/payments";
import { createTelegram, problem, type Update } from "@/kit/telegram";
import { linkInText, referenceInText } from "@/kit/text";

const paid = (receiptId: string, more: Partial<Answer> = {}): Answer => ({ paid: true, verified: true, problems: [], receiptId, amount: 100, currency: "ETB", ...more });
const no = (more: Partial<Answer>): Answer => ({ paid: false, verified: false, problems: ["not_verified"], error: "No such receipt.", ...more });
const TO = [{ name: "Shop", account: "251911000042" }];

let answer: (q: Parameters<Chek>[0]) => Answer | Promise<Answer>;
let shop: Payments;
beforeEach(() => {
  answer = () => paid("telebirr:AAA");
  shop = createPayments({ file: ":memory:", chek: async (q) => answer(q), to: TO });
});
afterEach(() => { shop.close(); vi.unstubAllGlobals(); });

describe("payments", () => {
  it("asks chek about this order and my accounts", async () => {
    const order = shop.open("1", "Pack", 100);
    let asked;
    answer = (q) => { asked = q; return paid("x:1"); };
    expect(await shop.submit("1", { receipt: "R" })).toMatchObject({ state: "paid", order: { id: order.id, amount: 100 } });
    expect(asked).toEqual({ receipt: "R", order: { amount: 100, after: order.createdAt, to: TO } });
  });

  it("one receipt pays once, even when two people send it at the same moment", async () => {
    shop.open("1", "Pack", 100);
    shop.open("2", "Pack", 100);
    const states = (await Promise.all([shop.submit("1", { receipt: "R" }), shop.submit("2", { receipt: "R" })])).map((r) => r.state);
    expect(states.sort()).toEqual(["paid", "used"]);
    expect(shop.undelivered()).toHaveLength(1);
  });

  it("one order is delivered once when its own user sends two receipts together", async () => {
    shop.open("1", "Pack", 100);
    let i = 0;
    answer = () => paid(`x:${i++}`);
    const states = (await Promise.all([shop.submit("1", { receipt: "A" }), shop.submit("1", { receipt: "B" })])).map((r) => r.state);
    expect(states.sort()).toEqual(["no-order", "paid"]);
  });

  it("a cancel during the check wins, and the receipt stays free", async () => {
    shop.open("1", "Pack", 100);
    answer = () => { shop.cancel("1"); return paid("x:9"); };
    expect((await shop.submit("1", { receipt: "R" })).state).toBe("no-order");
    answer = () => paid("x:9");
    shop.open("1", "Pack", 100);
    expect((await shop.submit("1", { receipt: "R" })).state).toBe("paid");
  });

  it("keeps the order open when the bank is silent, and never pays without a receipt id", async () => {
    shop.open("1", "Pack", 100);
    answer = () => no({ code: "unreachable" });
    expect((await shop.submit("1", { receipt: "R" })).state).toBe("later");
    answer = () => ({ ...paid(""), receiptId: undefined });
    expect((await shop.submit("1", { receipt: "R" })).state).toBe("refused");
    expect(shop.current("1")).toBeDefined();
  });

  it("holds new banks for a person, once", async () => {
    const { id } = shop.open("1", "Pack", 100);
    answer = () => paid("hijra:1", { beta: true });
    expect((await shop.submit("1", { receipt: "R" })).state).toBe("review");
    expect(shop.undelivered()).toEqual([]);
    expect(shop.approve(id)).toMatchObject({ state: "paid" });
    expect(shop.approve(id)).toBeUndefined();
    expect(shop.reject(id)).toBeUndefined();
  });

  it("limits tries, and gives open orders their own cents when asked to", async () => {
    shop.open("1", "Pack", 100);
    answer = () => no({ code: "notFound" });
    for (let i = 0; i < 10; i++) expect((await shop.submit("1", { receipt: "R" })).state).toBe("refused");
    expect((await shop.submit("1", { receipt: "R" })).state).toBe("slow-down");
    const cents = createPayments({ file: ":memory:", chek: async () => no({}), to: TO, uniqueCents: true });
    const amounts = Array.from({ length: 99 }, (_, i) => cents.open(String(i), "Pack", 100).amount);
    expect(new Set(amounts).size).toBe(99);
    expect(Math.max(...amounts)).toBeLessThan(101);
    expect(() => cents.open("late", "Pack", 100)).toThrow();
    cents.close();
  });
});

describe("the bot", () => {
  const OWNER = 99;
  let sent: { chat: number | string; text: string; buttons?: unknown }[];
  let bot: ReturnType<typeof createShop>;
  const said = (chat: number) => sent.filter((s) => Number(s.chat) === chat).map((s) => s.text).join("\n");
  const say = (id: number, text: string, type = "private"): Update => ({ update_id: 1, message: { chat: { id, type }, from: { id }, text } });
  const press = (id: number, data: string): Update => ({ update_id: 1, callback_query: { id: "q", from: { id }, data } });
  beforeEach(() => {
    sent = [];
    bot = createShop({
      telegram: { send: async (chat, text, buttons) => sent.push({ chat, text, buttons }), answerButton: async () => true, photo: async () => Buffer.from("jpg") },
      payments: shop, owner: OWNER, payTo: [{ bank: "Telebirr", ...TO[0] }], readPhoto: async () => ({ receipt: "FROMPHOTO1", from: "text" }),
    });
  });

  it("sells: choose, pay, send, receive", async () => {
    await bot.handle(say(1, "/start"));
    await bot.handle(press(1, "buy:small"));
    expect(said(1)).toMatch(/Send exactly 100\.00 birr[\s\S]*251911000042/);
    await bot.handle(say(1, "Dear customer, see https://transactioninfo.ethiotelecom.et/receipt/ABCD1234EF now"));
    expect(said(1)).toMatch(/Here is your Small pack/);
    expect(shop.undelivered()).toEqual([]);
  });

  it("takes the price from the shop, never from the button", async () => {
    await bot.handle(press(1, "buy:small:1"));
    await bot.handle(press(2, "buy:free"));
    expect(shop.current("1")!.amount).toBe(100);
    expect(shop.current("2")).toBeUndefined();
  });

  it("asks for what the bank needs and goes on with it", async () => {
    await bot.handle(press(1, "buy:small"));
    const asked: unknown[] = [];
    answer = (q) => { asked.push([q.receipt, q.bank, q.phone]); return !q.bank ? no({ field: "bank", choices: ["cbebirr", "dashen"] }) : !q.phone ? no({ field: "phone", error: "Payer's phone?" }) : paid("cbebirr:1"); };
    await bot.handle(say(1, "DTS41AB2C90"));
    await bot.handle(press(1, "bank:cbebirr"));
    await bot.handle(say(1, "0911 000 042"));
    expect(asked).toEqual([["DTS41AB2C90", undefined, undefined], ["DTS41AB2C90", "cbebirr", undefined], ["DTS41AB2C90", "cbebirr", "0911 000 042"]]);
    expect(said(1)).toMatch(/Here is your/);
  });

  it("only the owner can approve", async () => {
    await bot.handle(press(1, "buy:small"));
    answer = () => paid("hijra:2", { beta: true });
    await bot.handle(say(1, "1234567"));
    const { id } = { id: 1 };
    await bot.handle(press(1, `ok:${id}`));
    expect(said(1)).not.toMatch(/Here is your/);
    await bot.handle(press(OWNER, `ok:${id}`));
    expect(said(1)).toMatch(/Here is your/);
  });

  it("tells the owner about real money that does not fit", async () => {
    await bot.handle(press(1, "buy:small"));
    answer = () => ({ paid: false, verified: true, problems: ["wrong_amount"], amount: 90, currency: "ETB" });
    await bot.handle(say(1, "ABCD1234EF"));
    expect(said(OWNER)).toMatch(/wrong_amount[\s\S]*90 ETB/);
    expect(said(1)).toMatch(/amount is not the amount/);
  });

  it("stays silent in groups, reads photos, and delivers again after a crash", async () => {
    await bot.handle(say(1, "/start", "group"));
    expect(sent).toEqual([]);
    await bot.handle(press(1, "buy:small"));
    await bot.handle({ update_id: 2, message: { chat: { id: 1, type: "private" }, from: { id: 1 }, photo: [{ file_id: "f" }] } });
    expect(said(1)).toMatch(/I read FROMPHOTO1[\s\S]*Here is your/);
    shop.open("5", "Big pack", 450);
    answer = () => paid("x:crash");
    await shop.submit("5", { receipt: "R" });
    await bot.start();
    expect(said(5)).toMatch(/Here is your Big pack/);
  });
});

describe("the client", () => {
  const q = { receipt: "R", order: { amount: 1, after: new Date(), to: TO } };
  const reply = (body: unknown, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status })));

  it("says paid only for a complete yes", async () => {
    const chek = createChek({ url: "https://chek.test" });
    reply(paid("a:1"));
    expect((await chek(q)).paid).toBe(true);
    for (const [body, status] of [[paid("a:1"), 500], [{ ...paid("a:1"), paid: "true" }, 200], [{ ...paid("a:1"), verified: false }, 200], [{ ...paid("a:1"), receiptId: "" }, 200], ["<html>", 200], ["null", 200]] as const) {
      reply(body, status);
      expect((await chek(q)).paid).toBe(false);
    }
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    expect(await chek(q)).toMatchObject({ paid: false, code: "unreachable" });
  });

  it("refuses plain http except on this computer", () => {
    expect(() => createChek({ url: "http://chek.test" })).toThrow();
    expect(() => createChek({ url: "http://localhost:3000" })).not.toThrow();
  });
});

describe("small things", () => {
  it("never logs the bot token", () => {
    const token = `123456:${"A".repeat(35)}`;
    expect(problem(new Error(`failed https://api.telegram.org/bot${token}/getMe`))).not.toContain(token);
    expect(() => createTelegram("nonsense")).toThrow();
  });

  it("finds the receipt in a pasted message", () => {
    expect(linkInText("see https://cs.bankofabyssinia.com/slip/?trx=FT1 ok")).toBe("https://cs.bankofabyssinia.com/slip/?trx=FT1");
    expect(referenceInText("Transaction Number: ABCD1234EF")).toBe("ABCD1234EF");
    expect(referenceInText("You paid 100 birr. FT26345ABCDE")).toBe("FT26345ABCDE");
    expect(referenceInText("hello there friend")).toBeNull();
  });
});
