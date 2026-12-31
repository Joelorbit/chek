# Check, for coding agents

Check answers one question: is this Ethiopian payment receipt real, and does it pay for this order?

POST https://check.pro.et/api/verify with JSON, from a server only:

    { "receipt": "<link, reference, QR text or the whole bank SMS>",
      "order": { "amount": 1250, "after": "<ISO time with zone, when the order was made>",
                 "to": { "name": "<holder>", "account": "<full number>" } } }

Instead of `receipt` you can send `image`: a JPEG or PNG screenshot as base64, 3 MB at most. The answer then has `read`, what was found in it. Show it to the customer.

Optional header: `Authorization: Bearer <key>` for higher limits. Without it: 30 checks and 6 screenshots a minute per address. Allow 70 seconds before you give up on an answer.

Rules you must follow:

1. Deliver only when `paid === true`. `verified` alone is not enough.
2. Store `receiptId` in a UNIQUE column in the same statement that marks the order paid.
3. Take the amount, the accounts and the time from your own database, never from the customer.
4. If `beta` is true, let a person look before delivery.
5. `code: "unreachable"` is not a no. Keep the order open and try again later.
6. `verified: true` with `paid: false` is a real receipt that does not pay for this order. Show `problems` to a person. Some banks never print the hour, the receiver's account or a reference: https://check.pro.et/api/banks lists what each one `lacks`.
7. If `field` is `bank`, `account` or `phone`, ask the customer for it and send the same request again with it. For `bank`, offer `choices`. A link, a QR or the whole SMS already has it inside. `account` is asked only for a bare reference of CBE, Abyssinia or Zemen, after Check has tried the accounts in `order.to`.

TypeScript client to copy: https://github.com/Joelorbit/check/blob/main/client/check.ts
The whole flow, for bots, shops and apps: https://github.com/Joelorbit/check/blob/main/docs/INTEGRATE.md
All fields: https://check.pro.et/docs
