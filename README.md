<p align="center"><a href="https://sheesh.pro.et"><img src="docs/chek.png" alt="chek: a receipt coming out of a printer, stamped Real" width="720"></a></p>

# chek

Is this payment real? Give chek an Ethiopian bank or wallet receipt. It asks the bank itself and tells you.

Use it at **[sheesh.pro.et](https://sheesh.pro.et)**, or call it from your own shop. No key, no sign-up, no database.

## In your code

```js
const res = await fetch("https://sheesh.pro.et/api/verify", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    receipt: "what your customer sent", // a link, a reference or the bank SMS
    order: {
      amount: 1250,
      after: "2026-12-30T14:00:00+03:00", // when the order was made
      to: { name: "Your shop", account: "1000123456789" },
    },
  }),
});
const { paid, problems, receiptId } = await res.json();
```

`paid` is true only when the bank confirms a finished payment of that exact amount, in birr, to your name and account, made after the order. Otherwise `problems` says why.

**With real money:**

1. Call it from your server, never from the customer's browser.
2. Trust `paid`, not `verified`. A receipt can be real and still belong to another order.
3. Save `receiptId` in a UNIQUE column when you mark the order paid. chek stores nothing, so only you can see a receipt being used twice.

Everything else is in the [docs](https://sheesh.pro.et/docs).

A pasted bank SMS works too, and so does a screenshot: send `image` (base64) instead of `receipt`.

## In your project

Somebody pays you in a Telegram bot, a web shop or an app? [docs/INTEGRATE.md](docs/INTEGRATE.md) shows the whole flow in three steps. TypeScript projects can copy one file, [`client/chek.ts`](client/chek.ts). Coding agents can read [sheesh.pro.et/agents.md](https://sheesh.pro.et/agents.md).

The code is open and your access can be private: `CHEK_KEY` gives your projects 600 checks a minute, and `CHEK_PRIVATE=1` closes your copy to everyone else.

## Banks

| State | Banks |
| --- | --- |
| Read from many receipts | CBE, Telebirr, BOA, Dashen, Awash, eBirr |
| New, look at the answer yourself | M-Pesa, Zemen, CBE Birr, Siinqee, Wegagen, KAAFI, Abay, Amhara, Bunna, ZamZam, Hijra, Rammis |

## How it works

```
receipt ─ input/ ─ which bank, which reference
             │
          verify.ts ─ parsers/ ─ asks the bank, on its own address only
             │            └ relay.ts, for banks that only answer inside Ethiopia
          read.ts ─ gate.ts ─ is it a finished payment, with this reference?
             │
          order/ ─ does it pay for this order?
             │
          { paid, problems, receiptId }
```

- A link is only read for the reference inside it. chek never opens an address a customer sent.
- Anything unclear is a no. A bank that does not answer is `unreachable`, never `paid`.
- The engine is `src/chek`, the page is `src/ui`, and every bank is an entry in `src/chek/banks.json` with a reader in `src/chek/parsers`.

## Run it

Needs Node 24.

```sh
npm install
npm run dev     # http://localhost:3000
npm test
```

Or `docker compose up -d --build` on a server your domain points at.

Putting it online, DNS, and why Telebirr and M-Pesa need a machine in Ethiopia: [docs/DEPLOY.md](docs/DEPLOY.md).

[Contributing](CONTRIBUTING.md) and [reporting a security problem](SECURITY.md).

## License

[MIT](LICENSE). Not run by, or connected to, any bank.
