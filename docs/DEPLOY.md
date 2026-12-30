# Putting chek on sheesh.pro.et

## The words first

**Hosting** is a computer that is always on and runs chek. Your domain is not hosting. It is only a name.

**DNS** is the phone book of the internet. A browser that wants `sheesh.pro.et` asks DNS for the number (IP address) of the computer behind it, then talks to that computer. "Adding a DNS record" means writing a line in that book:

| Record | Says | Example |
| --- | --- | --- |
| `A` | this name is at this IP address | `sheesh` is at `196.188.0.10` |
| `CNAME` | this name is another name for that one | `sheesh` is `xxxx.vercel-dns-017.com` |
| `TXT` | a note, used to prove you own the name | `vc-domain-verify=...` |

Your records live with whoever gave you the name, here the `pro.et` panel. **Google DNS** (`8.8.8.8`) is only one of many public readers of the book. You do not add anything there. It is useful to check your work: open <https://dns.google/resolve?name=sheesh.pro.et&type=A>.

Readers keep a copy for a while. That time is the **TTL**, so a change can take from a few minutes to some hours to be seen everywhere.

**HTTPS** is the lock in the browser. Vercel and Caddy (below) both get the certificate for you, but only after DNS points at them.

**Bandwidth** is how much data your host sends out. chek is small: a first visit is about 340 KB and one check is about 1 KB, so 100 GB is roughly 300,000 first visits. Reading a photo without a QR code downloads a few MB more, once.

## Why Telebirr and M-Pesa fail on Vercel

Every request carries the IP address of the computer that sent it, and an address shows its country. Telebirr (Ethio Telecom) and Safaricom M-Pesa only answer Ethiopian addresses. Vercel's computers are abroad, so those two never answer them. No setting, DNS record or header changes this, because the address belongs to the machine.

The only fix is that a machine inside Ethiopia asks. chek calls it the **relay**, and it is simply a second copy of chek:

```
customer ── sheesh.pro.et (Vercel) ──┬── CBE, BOA, Dashen, Awash ...
                                     └── relay (your PC in Ethiopia) ── Telebirr, M-Pesa
```

If the relay is off, those two answer `unreachable`. They never answer `paid`, and the other banks keep working.

## Way 1: Vercel and a relay at home

### 1. The site

1. On [vercel.com](https://vercel.com) choose **Add New, Project** and import the `chek` repository. Change nothing and deploy.
2. In the project open **Settings, Domains** and add `sheesh.pro.et`.
3. Vercel shows the records it wants. Copy them exactly into the `pro.et` panel:

   | Type | Name | Value |
   | --- | --- | --- |
   | `CNAME` | `sheesh` | what Vercel shows, like `xxxx.vercel-dns-017.com` |
   | `TXT` | `_vercel` | what Vercel shows, like `vc-domain-verify=sheesh.pro.et,...` |

   Delete any `A` record for `sheesh` first: a name cannot have both `A` and `CNAME`. Vercel asks for the `TXT` because it sees `pro.et` as one domain shared by many people. If the panel does not let you create a name like `_vercel`, ask its support to add it, or use way 2.
4. Wait until Vercel shows the domain as valid, then open <https://sheesh.pro.et>.

Vercel's free plan includes 100 GB a month and pauses the site when that is used up. Read its terms on business use before you run a shop on the free plan.

### 2. The relay

You need a computer in Ethiopia that stays on. An old laptop is enough.

```sh
git clone https://github.com/Joelorbit/chek.git && cd chek
KEY=$(openssl rand -hex 32)
docker build -t chek .
docker run -d --name chek --restart unless-stopped -p 127.0.0.1:3000:3000 -e CHEK_PRIVATE=1 -e CHEK_KEY="$KEY" chek
echo "$KEY"
```

The key makes the relay private: only your site can use it. Keep it for step 3.

A home computer has no fixed public address, so Vercel cannot find it. [Tailscale Funnel](https://tailscale.com/docs/features/tailscale-funnel) gives it an https address, without opening your router:

```sh
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
sudo tailscale funnel --bg 3000
```

The first time, it prints a link to allow Funnel. Then it prints your address, like `https://my-pc.tail1234.ts.net`. Funnel is available on every Tailscale plan and starts again after a reboot.

Check the relay. It should say `notFound`, which means Telebirr answered:

```sh
curl https://my-pc.tail1234.ts.net/api/verify -H 'Content-Type: application/json' \
  -H "Authorization: Bearer $KEY" \
  -d '{"bank":"telebirr","receipt":"ABCD1234EF"}'
```

### 3. Connect them

In Vercel open **Settings, Environment Variables**, add `CHEK_RELAY` with that address and `CHEK_RELAY_KEY` with the key, and redeploy. Send the same `curl` to `https://sheesh.pro.et`, without the `Authorization` line. `notFound` means the whole path works. `unreachable` means it does not.

The site believes what the relay says, so only use a machine you control, and never someone else's address.

## Way 2: one server in Ethiopia

Rent a small server (VPS) from an Ethiopian host with an Ethiopian IP address. Then no relay is needed, and there is no Vercel.

1. In the `pro.et` panel add one record: type `A`, name `sheesh`, value the server's IP address.
2. On the server, with Docker installed and ports 80 and 443 open:

   ```sh
   git clone https://github.com/Joelorbit/chek.git && cd chek
   docker compose up -d --build
   ```

Caddy, which is part of the compose file, gets the HTTPS certificate by itself.

This is the better way once a business depends on it: one machine, always on. Way 1 costs nothing and is fine to start with.

Your own projects can have a private key with higher limits: see [your private access](INTEGRATE.md#your-private-access).

## Before real money

1. Make a small real payment to yourself with each bank you accept, and check it on the site and through the API.
2. Send the same receipt twice to your shop. The second must be refused by your UNIQUE `receiptId`.
3. Send it with another amount and another account. Both must give `paid: false`.
4. Turn the relay off and check Telebirr. It must say `unreachable`.
5. Hijra and Rammis are read through a pinned certificate exception that ends on 1 March 2027. After that they answer `unreachable` until `src/chek/net/cert-pin.ts` is reviewed.
