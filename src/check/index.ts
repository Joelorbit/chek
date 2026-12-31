/** What the customer sent goes in, what the bank says comes out. */
import { lookalikes } from "./input/letters";
import { read, type Found } from "./input/read";
import { checkPaid, parseOrder, type Order, type Verdict } from "./order/paid";
import { plainAccount } from "./order/receiver";
import { refuse, type Answer, type Refusal } from "./types";
import { verify } from "./verify";

export interface Question {
  /** A receipt link, a reference, the text of a receipt QR, or the whole bank SMS. */
  receipt?: unknown;
  /** True when that was read out of a picture. */
  picture?: unknown;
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

/** A person is asked for more only when nobody has the receipt without it. */
const isOpen = (said: Answer, { field }: Refusal) => !said.verified && (said.code === "notFound" || (said.code === "unreachable" && field === "bank"));

/** The bank is asked again with letters that look alike, because a reader of pictures mixes up S and 8. */
const MORE = 4;
const misread = (found: Found[]) => found.flatMap((one) =>
  lookalikes(one.ask.ref).filter((ref) => one.source.ref.test(ref) && (one.bank.guess?.test(ref) ?? true)).map((ref) => ({ ...one, ask: { ...one.ask, ref } }))).slice(0, MORE);

async function look(question: Question, order?: Order): Promise<Reply> {
  let receipt = text(question.receipt);
  let seen: Seen | undefined;
  if (!receipt && question.image) {
    const { readPhoto } = await import("./input/photo"); // heavy, and few questions need it
    const photo = await readPhoto(text(question.image));
    if ("code" in photo) return photo;
    ({ receipt } = seen = photo);
  }
  const { found, otherwise } = read({ receipt, bank: text(question.bank), account: text(question.account), phone: text(question.phone), own: accountsOf(order) });
  let said = await verify(found);
  if ((seen?.from === "text" || question.picture === true) && said && !said.verified && said.code === "notFound") {
    const other = await verify(misread(found));
    said = other?.verified ? other : { ...said, error: `${said.error} In the picture we read ${found[0].ask.ref}.` };
  }
  const answer = said && !(otherwise && isOpen(said, otherwise)) ? said : otherwise!;
  return seen ? { ...answer, read: seen } : answer;
}

export async function check(question: Question): Promise<Reply> {
  if (question.order === undefined) return look(question);
  const order = parseOrder(question.order);
  if (typeof order === "string") return refuse("input", order, { field: "order" });
  const answer = await look(question, order);
  return answer.verified ? { ...answer, ...checkPaid(answer, order) } : { ...answer, problems: ["not_verified"] };
}
