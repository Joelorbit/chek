"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { birr, stampFor, type Answer } from "./ask";

export type Paper =
  | { kind: "sample" }
  | { kind: "asking"; id: number }
  | { kind: "answer"; id: number; answer: Answer; expected?: number };

const SAMPLE: Answer = {
  verified: true, bank: "Telebirr", amount: 1250, currency: "ETB", senderName: "Hanna Tesfaye", receiverName: "Your shop",
  receiverAccount: "2519****0042", date: "30-12-2026 14:05:11", reference: "SAMPLE0001",
};

/** Feeds like a till: line by line, not smoothly. */
const feed = (lines: number) => ({ duration: 0.11 * lines, ease: (t: number) => Math.ceil(t * lines) / lines });

export function Printer({ paper }: { paper: Paper }) {
  const still = useReducedMotion();
  const key = paper.kind === "sample" ? "sample" : `${paper.kind}-${paper.id}`;
  const lines = paper.kind === "asking" ? 5 : 12;
  return (
    <div className="printer">
      <div className="slot" />
      <div className="tray">
        <AnimatePresence mode="wait" initial>
          <motion.div
            key={key}
            className="paper"
            initial={still ? false : { y: "-101%" }}
            animate={{ y: 0, transition: feed(lines) }}
            exit={still ? { opacity: 0, transition: { duration: 0 } } : { y: 260, rotate: 9, opacity: 0, transition: { duration: 0.28, ease: "easeIn" } }}
          >
            {paper.kind === "asking" ? <Asking /> : (
              <Slip answer={paper.kind === "sample" ? SAMPLE : paper.answer} expected={paper.kind === "answer" ? paper.expected : undefined} sample={paper.kind === "sample"} wait={still ? 0 : 0.11 * lines + 0.15} />
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

function Asking() {
  return (
    <div className="asking">
      <p>Asking the bank</p>
      <span className="dots" aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>
      <p className="fine">Some banks take up to 20 seconds.</p>
    </div>
  );
}

function Slip({ answer: a, expected, sample, wait }: { answer: Answer; expected?: number; sample: boolean; wait: number }) {
  const still = useReducedMotion();
  const stamp = stampFor(a, expected);
  const link = [a.bankPage, a.sourceUrl].find((u) => u && /^https?:\/\//.test(u));
  const rows: [string, string | undefined][] = [
    ["From", a.senderName], ["To", a.receiverName], ["Account", a.receiverAccount], ["Date", a.date], ["Reference", a.reference], ["Note", a.reason],
  ];
  return (
    <motion.div
      animate={still ? undefined : { x: [0, -5, 4, -2, 0], y: [0, 3, 0, 1, 0] }}
      transition={{ delay: wait + 0.16, duration: 0.3 }}
    >
      <p className="slip-head"><span>{a.bank ?? "chek"}</span>{sample && <span>Example</span>}</p>
      {a.amount !== undefined ? (
        <>
          <p className="amount">{birr(a.amount)} <small>{a.currency ?? ""}</small></p>
          {expected !== undefined && a.amount !== expected && <p className="fine">You expected {birr(expected)}</p>}
          <dl>
            {rows.map(([k, v]) => v && <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
        </>
      ) : (
        <p className="why">{a.error ?? "The bank did not confirm this receipt."}</p>
      )}
      {a.decodedOnly && <p className="fine">Read from the QR only. The bank did not answer, and a QR can be faked.</p>}
      {stamp.tone === "good" && !sample && <p className="fine">Before you hand anything over: is the receiver you, is the date today, and have you seen this reference before?</p>}
      {link && !sample && <a className="bank-link" href={link} target="_blank" rel="noreferrer">Open it on the bank&rsquo;s own site</a>}
      <div className="stamp-room">
        <motion.span
          className={`stamp ${stamp.tone}`}
          initial={still ? false : { scale: 3, opacity: 0, rotate: -24 }}
          animate={{ scale: 1, opacity: 1, rotate: -9 }}
          transition={{ delay: wait, duration: 0.17, ease: [0.6, 0, 1, 0.5] }}
        >
          {stamp.word}
        </motion.span>
      </div>
    </motion.div>
  );
}
