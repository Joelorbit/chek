import Link from "next/link";
import { banks } from "@/chek/banks";
import { Checker } from "@/ui/Checker";
import { Header } from "@/ui/Header";

const CALL = `const res = await fetch("https://sheesh.pro.et/api/verify", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    receipt: "what your customer sent",
    order: {
      amount: 1250,
      after: "2026-12-30T14:00:00+03:00",
      to: { name: "Your shop", account: "1000123456789" },
    },
  }),
});
const { paid, receiptId } = await res.json();

// Save receiptId as UNIQUE. One receipt pays for one order.
if (paid) await db.orders.markPaid(orderId, receiptId);`;

export default function Home() {
  return (
    <>
      <Header />
      <main>
        <Checker banks={banks.map((b) => ({ id: b.id, name: b.name, pattern: b.refPattern?.source }))}>
          <h1>Is this payment real?</h1>
          <p className="lead">A screenshot is easy to fake. Paste the receipt your customer sent: chek asks the bank itself and prints what the bank says.</p>
        </Checker>

        <section className="code">
          <div>
            <h2>One call from your shop</h2>
            <p>Send the receipt and the order. <code>paid</code> is true only when all of this holds:</p>
            <ul className="rules">
              <li>The bank has the receipt, and the payment is complete</li>
              <li>The amount matches to the cent, in birr</li>
              <li>The money went to your name and your account</li>
              <li>It was paid after the order was made</li>
            </ul>
            <p>No key and no sign-up. Anything unclear is <code>paid: false</code> with the reason.</p>
            <Link className="go" href="/docs">Read the docs</Link>
          </div>
          <pre tabIndex={0}><code>{CALL}</code></pre>
        </section>

        <section className="banks">
          <h2>{banks.length} banks and wallets</h2>
          <ul>
            {banks.map((b) => (
              <li key={b.id} className={b.beta ? "beta" : undefined}>{b.shortName}</li>
            ))}
          </ul>
          <p>Outlined names are new: chek has read few of their real receipts so far, so look at those answers yourself.</p>
        </section>
      </main>
    </>
  );
}
