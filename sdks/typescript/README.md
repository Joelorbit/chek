# @shees/chek

> TypeScript SDK for the [chek](https://chek.shees.pro.et) receipt verification API.

Verify Ethiopian bank transfer receipts from CBE, Telebirr, BOA, Dashen, M-Pesa (beta: not yet confirmed with a real receipt), Awash, Siinqee (beta: built from real receipts, not yet fetched live), eBirr, ZamZam (beta: one receipt shape confirmed so far), CBE Birr (beta: two real receipts confirmed so far), Bunna (beta: one real receipt confirmed so far), Wegagen (beta: three real share links confirmed so far), KAAFI (beta: two real receipts confirmed so far), Abay (beta: two real receipts confirmed so far), Hijra (beta: three real receipts confirmed so far), Rammis (beta: two real receipts confirmed so far) and Amhara (beta: two real receipts confirmed so far) (the live banks; `getBanks()` lists the current set). Zero runtime dependencies (uses the global `fetch`, Node.js ≥ 20).

From the hosted API at chek.shees.pro.et, Telebirr and M-Pesa come back as a 502 with `fallbackUrl` (the official receipt page), because they block cloud servers. Send the user there to check the amount and receiver.

Website: [chek.shees.pro.et](https://chek.shees.pro.et) · API reference: [chek.shees.pro.et/docs](https://chek.shees.pro.et/docs) · Integration guide and every SDK: [chek.shees.pro.et/developers](https://chek.shees.pro.et/developers) · Supported banks: [chek.shees.pro.et/banks](https://chek.shees.pro.et/banks)

> **Server-side only.** The hosted API does not send CORS headers on `/api/verify`, `/api/verify/batch`, `/api/banks` or `/api/health`, so browsers block these calls. Call chek from your backend.

## Install

```bash
git clone https://github.com/Joelorbit/chek.git && npm install ./chek/sdks/typescript
```

## Accept a payment

```ts
const { paid, problems, receiptId } = await chek.verify("cbe", linkFromCustomer, {
  order: { amount: 1250.5, after: order.createdAt, to: { name: "TIGIST ALEMU", account: "1000000006171" } },
});
if (paid) await savePayment(receiptId); // UNIQUE column: stops a receipt being used twice
```

`verify` throws `ChekAPIError` when the bank does not confirm the receipt: that is not paid either.

## Quick start

```ts
import { Chek, isVerified } from "@shees/chek";

const chek = new Chek(); // https://chek.shees.pro.et, 65 s timeout, at most 1 retry

// CBE: the receipt link (or just its Receipt ID) from the CBE app. No account number needed.
const result = await chek.verify("cbe", "https://mbreciept.cbe.com.et/fHCxExampleRcpt01");

if (isVerified(result)) {
  console.log(result.amount, result.currency, result.senderName);
}
```

Each bank's receipt formats come current first in `getBanks()` (lead with the first `supported` one in `b.formats`); see [Older receipts](#older-receipts) for legacy formats.

### `verified` is the only success signal

A `200` response does not always mean the payment is confirmed:

| Response | Meaning |
|---|---|
| `verified: true` | The bank confirmed the receipt. |
| `success: true, verified: false, decodedOnly: true` | BOA QR code decoded, but BOA could not be reached. A QR code can be forged; do not release goods on this. |
| `parsed: true` (from `/api/parse`) | Read from text the caller supplied. Never checked with the bank. |

Use `isVerified(result)` rather than `result.success`.

### QR codes (BOA, CBE Birr)

```ts
const r = await chek.verify("boa", "", { qrData: "KPHO0k4YlK/5s6..." });
// A CBE Birr receipt QR is its receipt link (receipt number + payer phone):
// await chek.verify("cbebirr", "", { qrData: scannedText });
```

### Batch (max 20)

```ts
const batch = await chek.verifyBatch([
  { bank: "cbe", reference: "https://mbreciept.cbe.com.et/fHCxExampleRcpt01" },
  { bank: "telebirr", reference: "CHQ0SAMPLE" },
]);

console.log(`${batch.verified}/${batch.total} verified, ${batch.failed} not, ${batch.cached} from cache`);
for (const item of batch.results) {
  if (item.success) console.log(item.index, isVerified(item), item.amount);
  else console.log(item.index, item.status, item.error); // e.g. 422 "Receipt not found"
}
```

More than 20 receipts (or none) throws `ChekValidationError` before any request. Each receipt also counts against the per-IP verify limit (30 per minute), and a batch is never retried after a 5xx or network error, so send long lists in chunks of `RECOMMENDED_BATCH_CHUNK` (15):

```ts
import { RECOMMENDED_BATCH_CHUNK } from "@shees/chek";

for (let i = 0; i < receipts.length; i += RECOMMENDED_BATCH_CHUNK) {
  const batch = await chek.verifyBatch(receipts.slice(i, i + RECOMMENDED_BATCH_CHUNK));
  // ...
}
```

A failed item has `success: false`, `status` and `error`, plus `fallbackUrl` when the server sends one for a geo-blocked bank, or `checkedUrl` (the bank page chek asked) on a 422.

### Banks and health

```ts
const { banks } = await chek.getBanks();
for (const b of banks) console.log(b.id, b.name, b.type, b.status, b.beta, b.requiresAccount, b.accountDigits);
// b.beta: live, but not yet confirmed with enough real receipts (M-Pesa, ZamZam, CBE Birr, Bunna, Wegagen, Siinqee, KAAFI, Abay, Hijra, Rammis, Amhara, Zemen)
// b.code is a deprecated alias of b.id
// b.formats: the bank's receipt formats, current first (status "current" | "legacy" | "deprecated")
console.log(banks.find((b) => b.id === "cbe")?.formats.find((f) => f.supported)?.label); // "Receipt ID or mbreciept.cbe.com.et link"

const health = await chek.getHealth(); // cached up to 5 minutes server-side
console.log(health.status, health.checkedAt, health.cached);
for (const b of health.banks) console.log(b.id, b.status, b.latencyMs); // reachable | unreachable | geo-blocked | ...
```

### Receipt download links

```ts
chek.getReceiptUrl("cbe", "fHCxExampleRcpt01");
// https://chek.shees.pro.et/api/receipt?bank=cbe&reference=fHCxExampleRcpt01 (redirects to CBE's own receipt page)
chek.getReceiptUrl("dashen", "B22WDTI00SAMPLE1");
// https://chek.shees.pro.et/api/receipt?bank=dashen&reference=B22WDTI00SAMPLE1 (redirects to Dashen's own receipt page)
```

Only `cbe`, `zemen`, `dashen` and `zamzam` are supported; anything else throws `ChekValidationError`, and so does a ZamZam receipt id that is not digits only. CBE, Dashen and ZamZam links redirect to the bank's own page; Zemen (and older CBE receipts) are served as the bank's PDF. A CBE FT reference or Dashen FT Ref typed in lowercase or with spaces is sent the way the bank prints it (`ft26 sample01` becomes `FT26SAMPLE01`); a CBE Receipt ID keeps its case. `verify` sends the reference as given and the server does the same.

### Older receipts

Older CBE receipts that only show an FT reference still work as a legacy format: pass the receiving account (at least the last 8 digits). CBE's older receipt service is often unreachable, so prefer the receipt link when you have it.

```ts
await chek.verify("cbe", "FT26SAMPLE01", { accountNumber: "1000000006171" });
chek.getReceiptUrl("cbe", "FT26SAMPLE01", "1000000006171"); // the bank's PDF
```

## Errors

| Class | When |
|---|---|
| `ChekAPIError` | Any non-2xx. `statusCode`, `serverMessage` (the API's `error` text, also in `message`), `fallbackUrl` (geo-blocked banks), `checkedUrl` (on a 422: the bank page chek asked), `body`. |
| `ChekRateLimitError` | 429. `retryAfterSeconds` from the `Retry-After` header. |
| `ChekPayloadTooLargeError` | 413 (verify body > 16 KB, batch > 64 KB). |
| `ChekValidationError` | Rejected before sending (batch size, receipt URL input). |
| `ChekNetworkError` | DNS, connection or TLS failure, or your `AbortSignal` fired. |
| `ChekTimeoutError` | An attempt took longer than `timeoutMs`. |

Status codes: 400 bad input, 404 unsupported bank, 413 too large, 422 receipt not found or failed verification, 429 rate limited, 502 bank unreachable or geo-blocked, 500 internal error.

## Timeouts and retries

- Each attempt waits up to **65 s** (`DEFAULT_TIMEOUT_MS`). The server may spend up to 60 s on a slow bank (older CBE PDFs).
- **At most one retry** (`MAX_RETRIES = 1`), and only where it is safe (the same rule in every chek SDK):
  - `GET` (banks, health): a network error or a 5xx.
  - verify: a network error, or a 429/503 whose `Retry-After` is at most 60 s.
  - batch: only a 429/503 with a short `Retry-After`. Never a network error or a 5xx: a 504 means the batch ran out of server time, and replaying it would hit every bank again and charge every receipt against the rate limit.
  - Never: timeouts, other 4xx, a geo-blocked bank (502 with `fallbackUrl`). A 500/502/504 on verify is not retried either: the server already ran the check, with its own 2 attempts per bank.
- The retry waits for `Retry-After` (a longer wait than 60 s is thrown as `ChekRateLimitError` instead); a network-error retry waits 1-2 s. Timeouts are never retried because the server may still be working on the request.
- The server tries each bank at most 2 times, so one `verify()` reaches the bank at most **4 times**.

```ts
const chek = new Chek({
  baseUrl: "https://chek.shees.pro.et",
  timeoutMs: 65_000,   // per attempt
  maxRetries: 1,       // 0 or 1; larger values are capped at 1
  defaultHeaders: { "X-Request-Source": "my-app" },
});

await chek.verify("cbe", "https://mbreciept.cbe.com.et/fHCxExampleRcpt01", {}, { timeoutMs: 30_000, retries: 0, signal });
```

## Not covered

`/api/parse` and `/api/ocr` have no SDK methods; call them with `fetch`. Results from `/api/parse` are never verified.

## Contract tests

The SDK's tests (`tests/sdk/typescript-sdk.test.ts` in the repo root) decode the shared fixtures in `sdks/fixtures/api-contract.json`, which `tests/contract/sdk-fixtures.test.ts` checks against the real route handlers.

Build: `npm install && npm run build` (writes the committed `index.js` and `index.d.ts`; CI fails if they are out of date).

## License

MIT
