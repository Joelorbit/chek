import Link from "next/link";
import { banks } from "@/chek/banks";
import { Checker } from "@/ui/Checker";
import { Code } from "@/ui/Code";
import { Header } from "@/ui/Header";
import { Tick } from "@/ui/icons";
import { cardOf } from "@/ui/recognize";

const CALL = {
  JavaScript: `const res = await fetch("https://check.pro.et/api/verify", {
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

// Save receiptId as UNIQUE: one receipt pays for one order.
if (paid) await db.orders.markPaid(orderId, receiptId);`,
  Python: `import requests

answer = requests.post("https://check.pro.et/api/verify", timeout=65, json={
    "receipt": "what your customer sent",
    "order": {
        "amount": 1250,
        "after": "2026-12-30T14:00:00+03:00",
        "to": {"name": "Your shop", "account": "1000123456789"},
    },
}).json()

# Save receiptId as UNIQUE: one receipt pays for one order.
if answer["paid"]:
    mark_paid(order_id, answer["receiptId"])`,
  cURL: `curl https://check.pro.et/api/verify \\
  -H "Content-Type: application/json" \\
  -d '{
    "receipt": "what your customer sent",
    "order": {
      "amount": 1250,
      "after": "2026-12-30T14:00:00+03:00",
      "to": { "name": "Your shop", "account": "1000123456789" }
    }
  }'`,
};

const MATCH = [
  ["Amount", "1,250.00", "1,250.00"],
  ["Name", "Your shop", "Your shop"],
  ["Account", "1000123456789", "1****6789"],
  ["Time", "After 14:00", "14:05"],
];

export default function Home() {
  return (
    <>
      <Header />
      <main>
        <Checker banks={banks.map(cardOf)}>
          <h1>Is this payment real?</h1>
          <p className="lead">Screenshots are easy to fake. Paste what your customer sent, and chek asks the bank itself.</p>
        </Checker>

        <section className="shop">
          <div>
            <h2>Let your shop check by itself</h2>
            <p>Send the receipt and the order in one request. <code>paid</code> is true only when the bank confirms the payment and everything fits. If anything is unclear, it is false, with the reason.</p>
            <table className="match">
              <thead><tr><td /><th>Your order</th><th>The bank</th><td /></tr></thead>
              <tbody>{MATCH.map(([what, order, bank]) => <tr key={what}><th>{what}</th><td>{order}</td><td>{bank}</td><td><Tick /></td></tr>)}</tbody>
            </table>
            <Link className="go" href="/docs">Read the docs</Link>
          </div>
          <Code samples={CALL} />
        </section>
      </main>
    </>
  );
}
