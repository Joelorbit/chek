/** What the customer sent goes in, what the bank says comes out. */
import { read } from "./input/read";
import { checkPaid, parseOrder, type Order, type Verdict } from "./order/paid";
import { plainAccount } from "./order/receiver";
import { refuse, type Answer } from "./types";
import { verify } from "./verify";

export interface Question {
  /** A receipt link, a reference, the text of a receipt QR, or the whole bank SMS. */
  receipt?: unknown;
  /** Or a screenshot of it: JPEG or PNG, as base64. */
  image?: unknown;
  /** Needed only when the answer asks for them. */
  bank?: unknown;
  account?: unknown;
  phone?: unknown;
  order?: unknown;
}

export interface Seen {
  receipt: string;
  from: "qr" | "text";
}

export type Reply = Answer & Partial<Verdict> & { read?: Seen };

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Bank accounts among the shop's own. A phone number, 2519XXXXXXXX, is a wallet. */
const accountsOf = (order?: Order) =>
  (order?.to ?? []).map(({ account }) => plainAccount(account)).filter((account) => !/^251[79]\d{8}$/.test(account)).slice(0, 3);

async function look(question: Question, relay?: string | null, order?: Order): Promise<Reply> {
  let receipt = text(question.receipt);
  let seen: Seen | undefined;
  if (!receipt && question.image) {
    const { readPhoto } = await import("./input/photo"); // heavy, and few questions need it
    const photo = await readPhoto(text(question.image));
    if ("code" in photo) return photo;
    ({ receipt } = seen = photo);
  }
  const sent = { receipt, bank: text(question.bank), account: text(question.account), phone: text(question.phone) };
  const found = read(sent);
  let answer = "code" in found ? found : await verify(found, relay);
  // Nobody is asked for an account that the order already names.
  for (const account of accountsOf(order)) {
    if (answer.verified || answer.field !== "account") break;
    const again = read({ ...sent, account });
    const said = "code" in again ? again : await verify(again, relay);
    if (said.verified || said.code !== "notFound") answer = said;
  }
  return seen ? { ...answer, read: seen } : answer;
}

export async function check(question: Question, relay?: string | null): Promise<Reply> {
  if (question.order === undefined) return look(question, relay);
  const order = parseOrder(question.order);
  if (typeof order === "string") return refuse("input", order, { field: "order" });
  const answer = await look(question, relay, order);
  return answer.verified ? { ...answer, ...checkPaid(answer, order) } : { ...answer, problems: ["not_verified"] };
}
