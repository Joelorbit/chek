/** What a bank's status says. A word that is on neither list is neither. */
const NO = [
  "fail", "unsuccess", "notsuccess", "notpaid", "notcomplete", "incomplete", "revers", "refund", "rolledback", "chargeback", "returned", "bounced",
  "cancel", "declined", "rejected", "expired", "void", "disput", "suspend", "error", "timeout", "timedout",
  "pending", "processing", "inprogress", "onhold", "initiated",
];
const YES = [
  "complete", "completed", "success", "successful", "succeeded", "transactioncompleted", "transactionsuccessful",
  "paid", "done", "approved", "settled", "confirmed", "posted", "ok",
];

const squeeze = (status: string) => status.toLowerCase().replace(/[\s._-]/g, "");

export const failed = (status = "") => NO.some((word) => squeeze(status).includes(word));
export const succeeded = (status = "") => !failed(status) && YES.includes(squeeze(status));

const LABEL =
  /(?:receiver|recipient|beneficiary|credited|credit|merchant|payee|transferred|transfer|transaction|settled|paid)[\s_.-]{0,4}(?:party[\s_.-]{0,4})?(?:name|account|acct|amount|reference|date|status|id\b|no\b|number)/i;

/** Text the payer typed that imitates a receipt. */
export const imitatesReceipt = (text = "") => LABEL.test(text);
