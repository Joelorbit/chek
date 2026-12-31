import type { Metadata } from "next";
import { banks } from "@/check/banks";
import type { Bank } from "@/check/banks/bank";
import type { Problem } from "@/check/order/paid";
import type { Code } from "@/check/types";
import { Code as Sample } from "@/ui/Code";
import { Header, REPO } from "@/ui/Header";
import { Logo } from "@/ui/Seal";

export const metadata: Metadata = { title: "Docs", description: "One request that tells you whether an Ethiopian payment is real and pays for your order." };

const REQUEST = `POST https://check.pro.et/api/verify
Content-Type: application/json

{
  "receipt": "https://transactioninfo.ethiotelecom.et/receipt/DLU0SAMPLE",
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
  "receiptId": "telebirr:DLU0SAMPLE",
  "bank": "telebirr",
  "bankName": "Telebirr",
  "bankPage": "https://transactioninfo.ethiotelecom.et/receipt/DLU0SAMPLE",
  "reference": "DLU0SAMPLE",
  "amount": 1250,
  "currency": "ETB",
  "date": "30-12-2026 14:05:11",
  "status": "Completed",
  "from": { "name": "Hanna Tesfaye", "account": "2519****0077" },
  "to": { "name": "Your shop", "account": "2519****0042" },
  "note": "shoes"
}`;

const REFUSED = `{
  "verified": false,
  "paid": false,
  "problems": ["not_verified"],
  "code": "input",
  "field": "bank",
  "choices": ["zamzam", "hijra", "rammis"],
  "error": "Which bank is this receipt from?"
}`;

const FIELDS = {
  receipt: "A receipt link, a reference number, the text inside a receipt QR, or the whole bank SMS.",
  image: "Instead of receipt: a JPEG or PNG screenshot as base64, 3 MB at most. The answer has read, what was found in it.",
  picture: "true when you read receipt out of a picture yourself. If the bank does not find it, letters that look alike are tried too.",
  bank: "Only when a reference fits several banks. The answer asks for it with field: \"bank\".",
  account: "Only for a bare reference of CBE, Abyssinia or Zemen: the last digits of an account. A link, an SMS or a QR has them inside, and the accounts in order.to are tried first. If they are still missing, the answer asks for them with field: \"account\".",
  phone: "The payer's phone, only for CBE Birr. The answer asks for it with field: \"phone\".",
  "order.amount": "What the order costs, in birr.",
  "order.after": "When the order was made, with a time zone. Older payments are refused.",
  "order.to": "Your account: the name as the bank prints it, and the full number. A list of up to 10 works too.",
};

const PROBLEMS: Record<Problem, string> = {
  not_verified: "The bank did not confirm the receipt. See code and error.",
  status_not_final: "The bank does not say that the payment is finished.",
  wrong_amount: "Not the amount of the order.",
  wrong_currency: "Not in birr.",
  wrong_receiver: "The money went to somebody else.",
  receiver_not_shown: "This receipt hides too much of the receiver's account to be sure. Look yourself.",
  too_old: "Paid before the order was made.",
  time_not_shown: "Paid on the day of the order, but this bank does not print the hour. When it is the only problem, you may decide to accept it.",
  date_in_future: "The bank's date is ahead of now.",
  date_unreadable: "The date could not be read.",
  suspicious_note: "A name or note on the receipt imitates the text of a receipt.",
  not_the_payers_receipt: "This is the receiver's copy. Take the payer's, or one payment could count twice.",
  no_bank_reference: "The bank printed no reference, so nobody can tell whether a receipt is used again.",
};

const ERRORS: Record<Code, string> = {
  input: "Something is missing or malformed. field says what.",
  unknownBank: "There is no such bank here.",
  notFound: "The bank has no such receipt.",
  notPaid: "The bank has it, but the payment did not go through.",
  mismatch: "The bank answered with another receipt than the one sent.",
  wrongLink: "A bank's address is written in the link, but it opens something else.",
  unreadable: "The bank answered, but there was no complete receipt in it.",
  unconfirmed: "The bank has it, but does not say that the payment is finished.",
  unreachable: "The bank did not answer. This is not a no: try again later.",
  tooMany: "More than 30 checks a minute from one address, 6 with a screenshot, or 600 with a key. wait says for how many seconds.",
  busy: "Too many screenshots at once. Try again in a minute, or send the link.",
  denied: "The key is wrong, or this copy is private.",
  internal: "Something went wrong here. Try again.",
};

const TITLES = {
  rules: "Three rules for real money",
  request: "What you send",
  more: "When one more thing is needed",
  problems: "Why it was not paid",
  errors: "Why it was not verified",
  banks: "Banks",
  project: "In a bot, a shop or an app",
  keys: "Private keys",
  run: "Run your own",
};
const Title = ({ id }: { id: keyof typeof TITLES }) => <h2 id={id}>{TITLES[id]}</h2>;

const Table = ({ head, rows }: { head: string[]; rows: [string, ...React.ReactNode[]][] }) => (
  <div className="table">
    <table>
      <thead><tr>{head.map((title) => <th key={title}>{title}</th>)}</tr></thead>
      <tbody>{rows.map(([name, ...cells]) => <tr key={name}><td><code>{name}</code></td>{cells.map((cell, i) => <td key={i}>{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>
);

/** What a bank wants when it gets a reference and no link. */
const alsoNeeds = ({ sources }: Bank) => {
  const { phone, account } = sources.at(-1)!;
  return phone ? "the payer's phone" : account && `last ${account.digits} digits of the ${account.of}'s account`;
};

export default function Docs() {
  return (
    <>
      <Header />
      <main className="docs">
        <nav aria-label="On this page">{Object.entries(TITLES).map(([id, title]) => <a key={id} href={`#${id}`}>{title}</a>)}</nav>
        <article>
          <h1>One request, one answer</h1>
          <p>Send what your customer sent you, and the order it should pay for. We work out the bank, ask it, and answer. No key and no sign-up.</p>
          <Sample samples={{ Request: REQUEST, Answer: PAID }} />

          <Title id="rules" />
          <p><strong>Call it from your server.</strong> A check made in the customer&rsquo;s browser can be changed by the customer.</p>
          <p><strong>Trust <code>paid</code>, not <code>verified</code>.</strong> <code>verified</code> means that the receipt is real. It can still be a real receipt for somebody else&rsquo;s order.</p>
          <p><strong>Save <code>receiptId</code> in a UNIQUE column</strong> in the same step that marks the order paid. We save nothing, so only you can see that a receipt was used before.</p>

          <Title id="request" />
          <Table head={["Field", "Meaning"]} rows={Object.entries(FIELDS)} />

          <Title id="more" />
          <p>The answer names the <code>field</code>. Ask your customer for it and send the same request again with it.</p>
          <Sample samples={{ Answer: REFUSED }} />

          <Title id="problems" />
          <Table head={["problems", "Meaning"]} rows={Object.entries(PROBLEMS)} />

          <Title id="errors" />
          <Table head={["code", "Meaning"]} rows={Object.entries(ERRORS)} />
          <p><code>error</code> is a sentence you can show. <code>bankPage</code> is where a person can look for themselves.</p>

          <Title id="banks" />
          <p>A receipt link is always enough. With a bare reference some banks want one thing more. Some leave out the hour, the receiver&rsquo;s account or the reference: then the receipt is confirmed, but never <code>paid</code>. Few real receipts of the new ones have been read so far, and their answers carry <code>beta: true</code>. The same list as data: <a href="/api/banks">/api/banks</a>.</p>
          <Table head={["bank", "Name", "Reference also needs", "Left out"]} rows={banks.map((bank) => [bank.id, <><Logo bank={bank.id} />{bank.short}{bank.beta && " (new)"}</>, alsoNeeds(bank), bank.lacks?.join(", ")])} />
          <p>For a transfer between two banks, use the receipt of the bank that sent the money. Each bank prints its own reference, so accept one bank&rsquo;s receipt per payment.</p>

          <Title id="project" />
          <p>The whole flow in three steps, with a file to copy, is in the <a href={`${REPO}/blob/main/docs/INTEGRATE.md`}>integration guide</a>. For a coding agent, use <a href="/agents.md">agents.md</a>.</p>

          <Title id="keys" />
          <p>On your own copy, set <code>CHECK_KEY</code> and send it as <code>Authorization: Bearer</code>. Your projects get 600 checks a minute, and <code>CHECK_PRIVATE=1</code> refuses everyone without a key.</p>

          <Title id="run" />
          <p>Telebirr, M-Pesa and Bunna only answer computers in Ethiopia, so a copy abroad asks them through one small file that runs there. How to set that up is in the <a href={`${REPO}#run-it`}>README</a>.</p>
        </article>
      </main>
    </>
  );
}
