/** Commercial Bank of Ethiopia. New receipts have a share link, older ones an FT reference and an account. */
import { byLabel } from "../text/labels";
import { pdfText } from "../text/pdf";
import { failed } from "../text/status";
import { amountFirst, first, json, obj, str } from "../text/value";
import { last, query, split, type Bank, type Read } from "./bank";

const NOT_FOUND =
  "CBE shows no receipt for this link. A payment from today would be there. CBE takes older ones down after about a day: for those send the FT reference and the last 8 digits of the account that was paid.";
const NOT_SETTLED = "CBE has this payment, but has not stamped it as finished. Ask again in a few minutes, before you hand anything over.";

const upper = (v: unknown) => (typeof v === "string" ? v.trim().toUpperCase() : "");

function readNew(body: Buffer): Read {
  const answer = json(body);
  if (!answer) return "unreachable"; // CBE's firewall sends a web page, with status 200
  const p = obj(obj(answer).payment);
  if (!str(p.referenceNo)) return "unreadable";

  // `side` is how the payment ended at the other bank or wallet.
  const [status, side] = [upper(p.status), upper(p.thirdPartyStatus)];
  const broken = status === "FAILED" || upper(p.statusDesc) === "FAILURE" || (side && side !== "SUCCESS" && upper(p.platformTransactionType) !== "A2A");
  const word = broken ? `Failed ${side}` : first(p.status, p.statusDesc, p.thirdPartyStatus);
  // CBE's own page puts its stamp on a receipt by the same rule.
  const stamped = side ? side === "SUCCESS" : !status || status === "COMPLETED";
  if (!stamped && !failed(word)) return ["unconfirmed", NOT_SETTLED];

  return {
    reference: p.referenceNo, amount: p.amount, currency: p.currency, date: p.dateTime, status: word, note: p.reason,
    from: p.payer, fromAccount: p.payerAccount,
    to: first(p.receiver, obj(p.otherBank).accountHolderName, obj(p.merchant).merchantName, obj(p.billPayment).payeeName),
    toAccount: first(p.receiverAccount, obj(p.otherBank).accountNumber),
  };
}

const labels = byLabel({
  sender: "Payer", receiver: "Receiver", amount: "Transferred Amount", date: "Payment Date & Time",
  reference: "Reference No\\.? ?\\(VAT Invoice No\\)", note: "Reason / Type of service",
}, ["Payment / Transaction Information"], "amount");

async function readOld(body: Buffer): Promise<Read> {
  const text = await pdfText(body);
  const f = text.includes("Commercial Bank of Ethiopia") ? labels(text) : null;
  if (!f?.reference) return "unreadable";
  const [from, fromAccount] = f.sender?.split("Account") ?? [];
  const [to, toAccount] = f.receiver?.split("Account") ?? [];
  return { ...f, reference: f.reference.split(" ")[0], amount: amountFirst(f.amount), from, fromAccount, to, toAccount };
}

/** A reader of pictures may take the & between the two for an 8 or a B. */
const WHOLE = /^(?<ref>FT[A-Z0-9]{10})[-&8B]?(?<account>\d{8})$/i;

export const cbe: Bank = {
  id: "cbe",
  name: "Commercial Bank of Ethiopia",
  short: "CBE",
  example: "https://mbreciept.cbe.com.et/fHCxMadeUp000001",
  hint: "Send the link from the CBE app, or the FT reference and the last 8 digits of the account that was paid.",
  guess: /^(?:FT[A-Z0-9]{8,12}$|fHCx|v\d{1,2}-)/i,
  capitals: /^FT[A-Z0-9]{8,12}$/,
  dates: "mdy",

  sites: ["mbreciept.cbe.com.et", "mb.cbe.com.et", "apps.cbe.com.et"],
  link(url) {
    const found = query(url, "id") ?? last(url);
    return found && (split(WHOLE, found.ref) ?? found);
  },
  whole: WHOLE,

  sources: [
    {
      ref: /^(?!FT[A-Z0-9]{8,12}$)[A-Z0-9][\w-]{9,79}$/i,
      host: "mbreciept.cbe.com.et",
      path: ({ ref }) => `/api/receipt/${ref}`,
      page: ({ ref }) => `https://mbreciept.cbe.com.et/${ref}`,
      headers: { Accept: "application/json", Referer: "https://mbreciept.cbe.com.et/" },
      timeoutMs: 10_000,
      // CBE sometimes denies a receipt it has.
      again: 404,
      tries: 4,
      printed: false,
      read: readNew,
      onError(status, body) {
        const { error, message, statusMessage } = obj(json(body));
        const gone = status === 502 && error === true && /could not retrieve the transaction/i.test(`${message} ${statusMessage}`);
        return status === 404 || gone ? ["notFound", NOT_FOUND] : undefined;
      },
    },
    {
      ref: /^FT[A-Z0-9]{8,12}$/i,
      account: { digits: 8, of: "receiver" },
      host: "apps.cbe.com.et:100",
      path: ({ ref, account }) => `/?id=${ref}${account}`,
      maxBytes: 5 * 1024 * 1024,
      timeoutMs: 30_000,
      tries: 3,
      down: "CBE's page for FT references is not answering. Ask the payer for the link from the CBE app: that one has its own page.",
      read: readOld,
    },
  ],
};
