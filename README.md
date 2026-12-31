<p align="center"><a href="https://check.pro.et"><img src="docs/check.gif" alt="A receipt link is pasted, the logo of Telebirr flies out of a wall of bank logos while the bank is asked, and the wall turns green: Real, with the amount, the receiver and the time" width="900"></a></p>

# Check

**Is this payment real?** Give it an Ethiopian bank or wallet receipt. It asks the bank itself and tells you.

Use it at **[check.pro.et](https://check.pro.et)**, or call it from your own project. No key, no sign-up, no database.

## Call it

```js
const res = await fetch("https://check.pro.et/api/verify", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    receipt: "what your customer sent", // a link, a reference or the whole bank SMS
    order: {
      amount: 1250,
      after: "2026-12-30T14:00:00+03:00", // when the order was made
      to: { name: "Your shop", account: "1000123456789" },
    },
  }),
});
const { paid, problems, receiptId } = await res.json();
```

`paid` is true only when the bank confirms a finished payment of exactly that amount, in birr, to your name and account, made after the order. Otherwise `problems` says why. A screenshot works too: send `image` as base64 instead of `receipt`.

**With real money:**

1. Call it from your server, never from the customer's browser.
2. Trust `paid`, not `verified`. A receipt can be real and still belong to another order.
3. Save `receiptId` in a UNIQUE column in the step that marks the order paid. Check stores nothing, so only you can see a receipt being used twice.

[docs/INTEGRATE.md](docs/INTEGRATE.md) has the whole flow for a Telegram bot, a shop or an app, and [`client/check.ts`](client/check.ts) is one file to copy into a TypeScript project. Every field is in the [docs](https://check.pro.et/docs). Coding agents read [agents.md](https://check.pro.et/agents.md).

## Banks

<p>
  <img src="public/banks/cbe.webp" width="42" alt="CBE" title="CBE">
  <img src="public/banks/telebirr.webp" width="42" alt="Telebirr" title="Telebirr">
  <img src="public/banks/boa.webp" width="42" alt="Abyssinia" title="Abyssinia">
  <img src="public/banks/mpesa.webp" width="42" alt="M-Pesa" title="M-Pesa">
  <img src="public/banks/dashen.webp" width="42" alt="Dashen" title="Dashen">
  <img src="public/banks/awash.webp" width="42" alt="Awash" title="Awash">
  <img src="public/banks/zemen.webp" width="42" alt="Zemen" title="Zemen">
  <img src="public/banks/cbebirr.webp" width="42" alt="CBE Birr" title="CBE Birr">
  <img src="public/banks/siinqee.webp" width="42" alt="Siinqee" title="Siinqee">
  <img src="public/banks/ebirr.webp" width="42" alt="eBirr" title="eBirr">
  <img src="public/banks/wegagen.webp" width="42" alt="Wegagen" title="Wegagen">
  <img src="public/banks/kaafi.webp" width="42" alt="KAAFI" title="KAAFI">
  <img src="public/banks/abay.webp" width="42" alt="Abay" title="Abay">
  <img src="public/banks/amhara.webp" width="42" alt="Amhara" title="Amhara">
  <img src="public/banks/bunna.webp" width="42" alt="Bunna" title="Bunna">
  <img src="public/banks/zamzam.webp" width="42" alt="ZamZam" title="ZamZam">
  <img src="public/banks/hijra.webp" width="42" alt="Hijra" title="Hijra">
  <img src="public/banks/rammis.webp" width="42" alt="Rammis" title="Rammis">
</p>

| | |
| --- | --- |
| Ready | CBE, Telebirr, Abyssinia, Dashen, Awash |
| New: compare the answer with the bank's page | M-Pesa, Zemen, CBE Birr, Siinqee, eBirr, Wegagen, KAAFI, Abay, Amhara, Bunna, ZamZam, Hijra, Rammis |

A link, a QR code or the whole SMS is enough. For a bare reference, CBE, Abyssinia and Zemen also want the last digits of an account. Check first tries the ones in your order, and only asks when none of them fits.

## How it works

```
what was sent ─ which bank? ─ ask the bank ─ read its answer ─ does it fit the order? ─ paid
```

| | |
| --- | --- |
| `src/check/input` | links, references, SMS, QR codes and screenshots |
| `src/check/banks` | one file per bank: its links, its address, its receipt |
| `src/check/verify.ts` | asks, and lets nothing through that the bank did not clearly confirm |
| `src/check/order` | does this receipt pay for this order? |
| `src/check/net` | the only way out, with limits on hosts, size and time, and who may ask |
| `src/app`, `src/ui` | the API and the page |
| `relay` | one small file for the banks that only answer in Ethiopia |

- Check never opens an address a customer sent. It takes the reference out of it and builds the bank's address itself.
- Anything unclear is a no, and a bank that does not answer is `unreachable`, never `paid`.
- What a payer typed, such as a note, decides nothing.
- Nothing is saved, and a payer's account number is never shown whole.

## Run it

Needs Node 24.

```sh
npm install
npm run dev                  # to work on it, at http://localhost:3000
npm test
npm run build && npm start   # to use it
```

On Vercel, import the repository: there is nothing to set. On your own server, point your domain at it and run `CHECK_DOMAIN=your.domain docker compose up -d --build`. Caddy gets the certificate.

**Telebirr, M-Pesa and Bunna** only answer computers in Ethiopia. When Check runs abroad, one small file in Ethiopia asks them for it:

- **On web hosting with PHP:** write a key of your own into [`relay/relay.php`](relay/relay.php) and upload it.
- **On a computer that stays on:** follow the first lines of [`relay/compose.yml`](relay/compose.yml). The computer gets an https address, and no port is opened.

Either must really stand in Ethiopia. Some Ethiopian hosting companies keep their computers in Europe, so ask first. Cloudflare has computers in Addis Ababa, but Telebirr does not let them in.

Then set `CHECK_RELAY` to the file's address, such as `https://example.et/relay.php`, and `CHECK_RELAY_KEY` to the same key. `openssl rand -hex 32` makes one. Whoever controls this file can make a false receipt look real, so use only your own.

**Private access:** `CHECK_KEY` gives each of your projects 600 checks a minute, and `CHECK_PRIVATE=1` closes a copy to everyone else.

See [how to help](CONTRIBUTING.md) and [how to report a security problem](SECURITY.md).

[MIT license](LICENSE). Check is not run by, or connected to, any bank, and the logos belong to their banks.
