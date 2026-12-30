# chek

Checks Ethiopian bank and wallet receipts with the bank that issued them. TypeScript, no database.

Based on [cheki](https://github.com/1RB/cheki) by 1RB (MIT).

Free, no signup, no API key. **18 live banks**, 13 in research.

## Accept a payment

```js
const res = await fetch("https://chek.shees.pro.et/api/verify", {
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
else console.log(problems);             // ["wrong_amount"]
```

- **Release goods only on `paid: true`.** `verified: true` alone means the receipt is real, not that it pays you.
- **Save `receiptId` in a UNIQUE column.** chek has no database, so only your side can know a receipt was already used.
- Call it from your server. Take the amount, time and account from your own records, never from the customer.
- A transfer between two banks can have a receipt at each bank, with different ids. For each of your accounts, accept receipts from one side only.
- Telebirr and M-Pesa answer only Ethiopian networks: host chek in Ethiopia to check them.

Only want to know whether a receipt is real? Leave `order` out. Every endpoint and field is in `/docs`.

## Run it

Needs Node.js 24 or newer.

```sh
npm ci --ignore-scripts
npm run dev            # http://localhost:3000
```

### Deploy with Docker

```sh
# point chek.shees.pro.et at this server, then
docker compose up -d --build
```

Caddy gets the HTTPS certificate. chek itself has no open port, because its rate limits trust the address Caddy reports.

## Security

- chek only ever connects to the bank hosts in `src/lib/manifest/banks.json`, over checked TLS, with redirects and private addresses refused.
- Receipts whose note imitates a label ("Transferred Amount 5,000 ETB") are refused; `tests/security/label-injection.test.ts` attacks every text parser this way. cheki 1.6.0 is open to this for CBE's older PDF and Dashen.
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
| `src/lib/manifest/banks.json` | every bank, host and format |
| `sdks`, `python` | clients for TypeScript, Python, Go, PHP and Dart (install from this repository; not on the registries) |

## License

MIT, see [LICENSE](LICENSE).
