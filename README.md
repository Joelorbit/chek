# chek

Checks Ethiopian bank and wallet receipts with the bank that issued them, and confirms that a receipt really pays for an order. TypeScript, no database.

Based on [cheki](https://github.com/1RB/cheki) by 1RB (MIT).

## Two questions, two endpoints

| | Question | Use it for |
| --- | --- | --- |
| `POST /api/verify` | Is this receipt real? | Looking a receipt up. No key. |
| `POST /api/v1/confirm` | Does this receipt pay for **this order**? | **Releasing goods or money.** Needs a key. |

A real receipt can be for someone else, for less money, from last month, or already used. `verified: true` says nothing about any of that. Only `accepted: true` from `/api/v1/confirm` means paid.

## Accept a payment

```ts
// On your server only. The key must never reach a browser or an app.
export async function isOrderPaid(order: Order, customerReceipt: string) {
  const res = await fetch("https://chek.shees.pro.et/api/v1/confirm", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.CHEK_API_KEY}`,
    },
    body: JSON.stringify({
      reference: customerReceipt, // a receipt link; or send bank + reference
      orderId: order.id,
      amount: order.total, // ETB, from your database, never from the customer
      paidAfter: order.createdAt.toISOString(),
      receivers: [{ name: "YOUR ACCOUNT NAME", account: "1000000006171" }],
    }),
    signal: AbortSignal.timeout(65_000),
  });
  const body = await res.json();
  return body.accepted === true; // not res.ok, not success, not verified
}
```

What it checks, all of it on the bank's live answer:

- the bank confirms the receipt, and its status is a known success word;
- the amount equals the order to the cent, in ETB;
- it was paid to one of your accounts. Banks usually mask the number, so a masked account counts only when the holder's name matches too;
- it was paid after the order was created;
- no other order has used it. The same order can retry safely;
- the payer's note does not imitate a receipt field.

Anything it cannot read is a refusal, with the cause in `reasons`. The full list is on `/docs#confirm`.

On your side: put a `UNIQUE` constraint on the returned `receiptId`, and treat timeouts and errors as "not paid yet".

### Limits you should know

- A transfer **between two banks** can have one receipt at each bank, with different references. chek cannot link them, so for each of your accounts accept receipts from one side only.
- Banks that print no time (only a date) are compared by day.
- Telebirr and M-Pesa answer only Ethiopian networks. Run chek on a server in Ethiopia to confirm them; elsewhere they return an error, never a guess.
- Beta readers (see `/banks`) are refused until you name them in `CHEK_CONFIRM_BETA_BANKS`. Test each with your own real receipts first.
- chek reads pages the banks publish. A bank can change or close them at any time; then receipts are refused.

## Run it

Needs Node.js 24 or newer.

```sh
npm ci --ignore-scripts
npm run dev            # http://localhost:3000
```

### Deploy with Docker

```sh
cp .env.example .env
npm run keygen -- my-shop      # prints a key for the shop and a line for CHEK_API_KEYS
# paste the line into .env, point chek.shees.pro.et at this server, then
docker compose up -d --build
```

Caddy gets the HTTPS certificate. chek itself has no open port, because its rate limits trust the address Caddy reports.

**Back up the `claims` volume.** It remembers which receipts were used. If it is lost, a receipt could be used again within your `paidAfter` window.

### Deploy on Vercel

There is no disk, so set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (with eviction off), or `CHEK_CLAIMS=caller` if your own database enforces a unique `receiptId`. Telebirr and M-Pesa will not work from there.

All settings are in [.env.example](.env.example). Without keys, or without somewhere to remember used receipts, `/api/v1/confirm` answers 503 instead of guessing.

## Security

- API keys are 256-bit and stored only as SHA-256 hashes. To revoke one, remove its line and restart.
- chek only ever connects to the bank hosts in `src/lib/manifest/banks.json`, over checked TLS, with redirects and private addresses refused.
- Receipts whose note imitates a label ("Transferred Amount 5,000 ETB") are refused; `tests/security/label-injection.test.ts` attacks every text parser this way. cheki 1.6.0 is open to this for CBE's older PDF and Dashen.
- `/api/v1/confirm` never reads the receipt cache.
- The certificates of Hijra and Rammis had expired and are pinned by key until 2027-03-01. After that those two fail closed until the pins in `src/lib/http/cert-pin.ts` are reviewed.

Report problems privately through GitHub security advisories.

## Develop

```sh
npm test
npm run typecheck
npm run lint
npm run health-check -- --dry-run   # asks every bank with a fake reference
npm run cli -- verify cbe <receipt link>
```

| Path | What |
| --- | --- |
| `src/lib/parsers` | one reader per bank |
| `src/lib/pay` | keys, order checks, used receipts |
| `src/lib/manifest/banks.json` | every bank, host and format |
| `sdks/typescript` | typed client (copy it; not on npm) |

## License

MIT, see [LICENSE](LICENSE).
