/** The copy-paste integration shown on the home page and in the docs. */
export const PAID_SNIPPET = `const res = await fetch("https://chek.shees.pro.et/api/verify", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    bank: "cbe",
    reference: linkFromCustomer,
    order: {
      amount: 1250.5,                      // from your database
      after: "2026-12-30T09:00:00+03:00",  // when the order was created
      to: { name: "TIGIST ALEMU", account: "1000000006171" }, // your account
    },
  }),
});
const { paid, problems, receiptId } = await res.json();

if (paid) await savePayment(receiptId); // UNIQUE column: throws if already used
else console.log(problems);             // ["wrong_amount"]`;

/** Every value \`problems\` can hold, in plain words. */
export const PROBLEM_TEXT = {
  not_verified: "The bank did not confirm this receipt",
  status_not_final: "The payment is pending or its status is unknown",
  wrong_amount: "The amount is not the order's amount",
  wrong_currency: "Not paid in ETB",
  wrong_receiver: "Paid to someone else",
  receiver_not_shown: "The bank does not show which account was paid",
  date_unreadable: "The payment date is missing or unclear",
  too_old: "Paid before the order was created",
  date_in_future: "The receipt is dated in the future",
  suspicious_note: "The note imitates receipt fields",
  no_bank_reference: "The bank printed no reference",
} as const satisfies Record<import("./paid").Problem, string>;
