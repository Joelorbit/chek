import { first, json, mask, obj, str } from "../text/value";
import { query, type Ask, type Bank, type Read } from "./bank";

const UNCONFIRMED =
  "Amhara Bank could not look this up. That happens with real receipts too, so check the reference and try again later.";

/** The first real party. Transfers between banks also pass through Amhara's own "A2A Transfer" accounts, such as ETB123. */
const person = (...names: unknown[]) => names.map((name) => str(name)).find((name) => name && !/^A2A Transfer/i.test(name));
const account = (...numbers: unknown[]) => names(numbers).find((number) => !/^[A-Z]{3}\d+$/i.test(number));
const names = (values: unknown[]) => values.flatMap((value) => str(value) ?? []);

/** "2609060908" is 2026-09-06 09:08. */
function when(time: unknown, day: unknown): string | undefined {
  const minute = str(time) ?? "";
  if (/^\d{10}$/.test(minute)) return minute.replace(/(..)(..)(..)(..)(..)/, "20$1-$2-$3 $4:$5");
  return str(day)?.replace(/^(\d{4})(\d\d)(\d\d)$/, "$1-$2-$3");
}

/** Every "no" comes as { status: false, message }. Only this message is about the reference. */
const refusal = (message: unknown): Read => (/^invalid input\.?$/i.test(str(message) ?? "") ? "notFound" : ["unconfirmed", UNCONFIRMED]);

function read(body: Buffer): Read {
  const answer = obj(json(body));
  if (answer.status === false) return refusal(answer.message);
  const r = obj(answer.data);
  if (answer.status !== true || !str(r.transactionReference)) return "unreadable";
  return {
    reference: r.transactionReference, amount: r.amount, currency: r.currencyId, date: when(r.dateTime, r.bookingDate),
    status: str(r.status)?.toUpperCase() === "MAT" ? "Completed" : `Not completed (${str(r.status) ?? "no status"})`,
    from: person(r.sendorName, r.debitorName), fromAccount: account(r.sendorAccount, r.debitAccount),
    to: person(r.receiverName, r.creditorName),
    toAccount: mask(account(r.reveiverAccount, r.receiverAccount, r.creditAccountId)), // the bank's own page hides it too
    incoming: !!first(r.sendorName, r.sendorAccount),
  };
}

function qr(text: string): Ask | null {
  const { transactionId, creditAccountNo, ...more } = obj(text.length <= 512 ? json(Buffer.from(text)) : null);
  const ref = str(transactionId);
  return ref && creditAccountNo !== null && !Object.keys(more).length ? { ref } : null;
}

export const amhara: Bank = {
  id: "amhara",
  name: "Amhara Bank",
  short: "Amhara",
  beta: true,
  example: "https://receipt.amharabank.com.et/?trx=FT26365SHOES",
  guess: /^FT\d{5}[A-Z0-9]{5}$/i,
  capitals: /^FT\d{5}[A-Z0-9]{5}$/,
  sites: ["receipt.amharabank.com.et", "transaction.amharabank.com.et"],
  link: (url) => query(url, "trx"),
  qr,
  sources: [{
    ref: /^FT\d{5}[A-Z0-9]{5}$/,
    host: "transaction.amharabank.com.et",
    path: ({ ref }) => `/${ref}`,
    page: ({ ref }) => `https://receipt.amharabank.com.et/?trx=${ref}`,
    headers: { Accept: "application/json" },
    onError(status, body) {
      const answer = obj(json(body));
      return (status === 400 || status === 500) && answer.status === false ? refusal(answer.message) : undefined;
    },
    read,
  }],
};
