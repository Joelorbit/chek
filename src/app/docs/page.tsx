import type { Metadata } from "next";
import { banks } from "@/chek/banks";
import type { Bank } from "@/chek/types";
import { Header, REPO } from "@/ui/Header";

export const metadata: Metadata = { title: "Docs", description: "One endpoint that tells you whether an Ethiopian payment is real and pays for your order." };

const REQUEST = `POST https://sheesh.pro.et/api/verify
Content-Type: application/json

{
  "receipt": "https://transactioninfo.ethiotelecom.et/receipt/DET0SAMPLE",
  "order": {
    "amount": 1250,
    "after": "2026-12-30T14:00:00+03:00",
    "to": { "name": "Your shop", "account": "251911000042" }
  }
}`;

const PAID = `{
  "verified": true,
  "paid": true,
  "problems": [],
  "receiptId": "telebirr:DET0SAMPLE",
  "bankCode": "telebirr",
  "amount": 1250,
  "currency": "ETB",
  "senderName": "Hanna Tesfaye",
  "receiverName": "Your shop",
  "date": "30-12-2026 14:05:11"
}`;

const REFUSED = `{
  "verified": false,
  "paid": false,
  "problems": ["not_verified"],
  "code": "input",
  "field": "bank",
  "choices": ["dashen", "awash"],
  "error": "Which bank is this receipt from?"
}`;

const FIELDS: [string, string][] = [
  ["receipt", "A receipt link, a reference number, the text inside a receipt QR, or the whole bank SMS."],
  ["image", "Instead of receipt: a JPEG or PNG screenshot as base64, 3 MB at most. The answer has read, what chek found in it."],
  ["bank", "Only when a typed reference fits several banks. chek answers with field: \"bank\" when it needs it."],
  ["account", "Only for some older receipts. chek answers with field: \"account\"."],
  ["phone", "The payer's phone, only for CBE Birr. chek answers with field: \"phone\"."],
  ["order.amount", "What the order costs, in birr."],
  ["order.after", "When the order was made, with a time zone. Older payments are refused."],
  ["order.to", "Your account: name as the bank prints it, and the full number. A list of up to 10 works too."],
];

const PROBLEMS: [string, string][] = [
  ["not_verified", "The bank did not confirm the receipt. See error."],
  ["status_not_final", "The bank does not say the payment is finished."],
  ["wrong_amount", "Not the amount of the order."],
  ["wrong_currency", "Not in birr."],
  ["wrong_receiver", "The money went to somebody else."],
  ["receiver_not_shown", "This bank's receipt hides too much of the receiver to be sure. Look yourself."],
  ["too_old", "Paid before the order was made."],
  ["date_in_future", "The bank's date is ahead of now."],
  ["date_unreadable", "chek could not read the date."],
  ["suspicious_note", "A name or note on the receipt imitates receipt text."],
  ["no_bank_reference", "The bank printed no reference, so reuse cannot be stopped."],
];

const CODES: [string, string][] = [
  ["input", "Something is missing or malformed. field says what."],
  ["notFound", "The bank has no such receipt."],
  ["gate:status", "The bank has it, but the payment did not go through."],
  ["unreachable", "The bank did not answer. This is not a no: try again later."],
  ["tooMany", "More than 30 checks in a minute from one address, 6 with a screenshot, or 600 with a key."],
  ["busy", "Too many screenshots at once. Try again in a minute, or send the link."],
  ["denied", "The key is wrong, or this copy of chek is private."],
];

const NAMES: Record<string, string> = { link: "receipt link", receiptId: "receipt link", reference: "reference", qr: "QR", account: "account", phone: "payer's phone" };
const accepts = (b: Bank) => [...new Set(b.formats.map((f) => f.inputs.map((i) => NAMES[i.name]).join(" and ")))].join(", or ");

const Table = ({ head, rows }: { head: [string, string]; rows: [string, string][] }) => (
  <div className="table">
    <table>
      <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.map(([a, b]) => <tr key={a}><td><code>{a}</code></td><td>{b}</td></tr>)}</tbody>
    </table>
  </div>
);

export default function Docs() {
  return (
    <>
      <Header />
      <main className="docs">
        <article>
          <h1>One endpoint</h1>
          <p>Send what your customer sent you. chek works out the bank, asks it, and answers. No key, no account.</p>
          <pre tabIndex={0}><code>{REQUEST}</code></pre>
          <pre tabIndex={0}><code>{PAID}</code></pre>

          <h2>Three rules for real money</h2>
          <p><strong>Call it from your server.</strong> A check made in the customer&rsquo;s browser can be changed by the customer.</p>
          <p><strong>Trust <code>paid</code>, not <code>verified</code>.</strong> <code>verified</code> means the receipt is real. It can still be a real receipt for someone else&rsquo;s order.</p>
          <p><strong>Store <code>receiptId</code> in a UNIQUE column</strong> in the same step that marks the order paid. chek saves nothing, so only you can see that a receipt was used before.</p>

          <h2>What you send</h2>
          <Table head={["Field", "Meaning"]} rows={FIELDS} />

          <h2>When chek needs one more thing</h2>
          <p>The answer names the <code>field</code>. Ask your customer for it and send the same request again with it.</p>
          <pre tabIndex={0}><code>{REFUSED}</code></pre>

          <h2>Why it was not paid</h2>
          <Table head={["In problems", "Meaning"]} rows={PROBLEMS} />

          <h2>Error codes</h2>
          <Table head={["code", "Meaning"]} rows={CODES} />
          <p>When there is a page to look at yourself, <code>bankPage</code> links to it.</p>

          <h2>Banks</h2>
          <p>The same list as data: <a href="/api/banks">/api/banks</a>. New banks have been read from few real receipts, and their answers carry <code>beta: true</code>.</p>
          <Table head={["bank", "Accepts"]} rows={banks.map((b) => [b.id, `${b.name}${b.beta ? " (new)" : ""}: ${accepts(b)}`])} />
          <p>For a transfer between two banks, use the receipt of the bank that sent the money. Each bank prints its own reference, so accept one bank&rsquo;s receipt per payment.</p>

          <h2>In a bot, a shop or an app</h2>
          <p>The whole flow in three steps, with a file to copy, is in the <a href={`${REPO}/blob/main/docs/INTEGRATE.md`}>integration guide</a>. For a coding agent, use <a href="/agents.md">agents.md</a>.</p>

          <h2>Private keys</h2>
          <p>On your own copy, set <code>CHEK_KEY</code> and send it as <code>Authorization: Bearer</code>. Your projects get 600 checks a minute, and <code>CHEK_PRIVATE=1</code> refuses everyone without a key.</p>

          <h2>Run your own</h2>
          <p>Telebirr and M-Pesa only answer from inside Ethiopia. How chek deals with that, and how to put it on your own domain, is in the <a href={`${REPO}/blob/main/docs/DEPLOY.md`}>deploy guide</a>.</p>
        </article>
      </main>
    </>
  );
}
