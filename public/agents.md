# chek, for coding agents

chek answers one question: is this Ethiopian payment receipt real, and does it pay for this order?

POST https://sheesh.pro.et/api/verify with JSON, from a server only:

    { "receipt": "<link, reference or QR text>",
      "order": { "amount": 1250, "after": "<ISO time with zone, when the order was made>",
                 "to": { "name": "<holder>", "account": "<full number>" } } }

Optional header: `Authorization: Bearer <key>` for higher limits. Without it: 30 checks a minute per address.

Rules you must follow:

1. Deliver only when `paid === true`. `verified` alone is not enough.
2. Store `receiptId` in a UNIQUE column in the same statement that marks the order paid.
3. Take the amount, the accounts and the time from your own database, never from the customer.
4. If `beta` is true, let a person look before delivery.
5. `code: "unreachable"` is not a no. Keep the order open and try again later.
6. If `field` is `bank`, `account` or `phone`, ask the customer for it and send the same request again with it. For `bank`, offer `choices`.

TypeScript client, order store and Telegram bot to copy: https://github.com/Joelorbit/chek/tree/main/src/kit
Guide: https://github.com/Joelorbit/chek/blob/main/docs/TELEGRAM.md
All fields: https://sheesh.pro.et/docs
