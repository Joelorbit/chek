/** M-Pesa Ethiopia, Safaricom's wallet: JSON with a PDF inside. It only answers Ethiopian networks. */
import { byLabel } from "../text/labels";
import { pdfAsRead } from "../text/pdf";
import { first, json, obj, str } from "../text/value";
import { last, query, type Bank, type Read } from "./bank";

const labels = byLabel({
  payment: "SETTLED AMOUNT",
  from: "(?:PAYER|SENDER|BUYER) NAME", fromAccount: "(?:PAYER PHONE|SENDER|BUYER PHONE) NUMBER",
  to: "RECEIVER NAME", toAccount: "RECEIVER (?:ACCOUNT )?NUMBER",
  shop: "RECEIVER BUSINESS NAME", till: "RECEIVER BUSINESS NUMBER",
  reference: "TRANSACTION ID", note: "PAYMENT REASON", status: "TRANSACTION STATUS",
}, [
  "[\\u1200-\\u139f/]", "TRANSACTION (?:DETAIL|INFORMATION|TYPE)", "PAYMENT (?:METHOD|CHANNEL)", "BANK NAME",
  "SERVICE FEE", "DISCOUNT", "\\+ 15% VAT", "TOTAL", "SCAN TO VERIFY", "THANK YOU",
], "status");

async function read(body: Buffer): Promise<Read> {
  const answer = obj(json(body));
  if (!("responseCode" in answer)) return "unreachable";
  if (String(answer.responseCode) !== "0") {
    const why = str(answer.responseDescription, 120)?.replace(/[^\x20-\x7e]/g, "");
    return ["notFound", `M-Pesa has no receipt with this number.${why ? ` It says: "${why}"` : ""}`];
  }
  const f = labels(await pdfAsRead(Buffer.from(String(answer.base64Data), "base64")));
  const row = /(\d{4}-\d\d-\d\d \d\d:\d\d(?::\d\d)?) ([\d,.]+)/.exec(f?.payment ?? "");
  if (!f || !row) return "unreadable";
  return { ...f, date: row[1], amount: row[2], to: first(f.to, f.shop), toAccount: first(f.toAccount, f.till) };
}

export const mpesa: Bank = {
  id: "mpesa",
  name: "M-Pesa Ethiopia",
  short: "M-Pesa",
  beta: true,
  ethiopiaOnly: true,
  example: "UL5MADEUP0",
  guess: /^[R-Z][A-L][1-9A-V][A-Z0-9]{7}$/i,
  capitals: /^[A-Z0-9]{6,20}$/,
  sites: ["m-pesabusiness.safaricom.et"],
  link: (url) => query(url, "trxNo") ?? last(url),
  sources: [{
    ref: /^[A-Z0-9]{6,20}$/,
    host: "m-pesabusiness.safaricom.et",
    path: ({ ref }) => `/api/receipt/getReceipt?trxNo=${ref}`,
    page: ({ ref }) => `https://m-pesabusiness.safaricom.et/receipt/${ref}`,
    headers: { Accept: "application/json, text/plain, */*", Referer: "https://m-pesabusiness.safaricom.et/" },
    maxBytes: 7 * 1024 * 1024,
    read,
  }],
};
