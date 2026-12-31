"use client";
import { useEffect, useState } from "react";
import type { Receipt } from "@/check/types";
import { birr, verdictOf, whenPaid, type Said } from "./ask";
import { CopyButton } from "./CopyButton";
import { Again, Out } from "./icons";
import type { Card } from "./recognize";
import { Banknote, Logo, Seal } from "./Seal";

export type View =
  | { kind: "wall" }
  | { kind: "asking"; bank?: string }
  | ({ kind: "answer"; example?: boolean } & Said);

interface Props {
  view: View;
  banks: Card[];
  /** The banks the typed text may be from. Empty while nobody knows. */
  lit: string[];
  /** The logo that travels between the wall and the seal. */
  traveller?: string;
  onPick: (bank: string) => void;
  onRetry: () => void;
  onClear: () => void;
}

/** One place for everything about the banks: which ones there are, which one is asked, and what it said. */
export function Stage({ view, banks, onRetry, onClear, ...wall }: Props) {
  const answer = view.kind === "answer" ? view.answer : undefined;
  const id = view.kind === "asking" ? view.bank : answer?.bank;
  const tone = answer && verdictOf(answer).tone;
  return (
    <div className="stage" data-tone={tone}>
      {view.kind === "wall" ? <><Banknote /><Wall banks={banks} {...wall} /></> : (
        <div className="result">
          <Banknote />
          <Seal bank={id} tone={tone} />
          {view.kind === "asking"
            ? <Waiting name={banks.find((bank) => bank.id === id)?.short} />
            : <Result {...view} card={banks.find((bank) => bank.id === id)} onRetry={onRetry} onClear={onClear} />}
        </div>
      )}
    </div>
  );
}

function Wall({ banks, lit, traveller, onPick }: Pick<Props, "banks" | "lit" | "traveller" | "onPick">) {
  return (
    <div className="wall">
      <ul data-some={lit.length > 0 || undefined}>
        {banks.map(({ id, short }, i) => (
          <li key={id} style={{ "--i": i } as React.CSSProperties}>
            <button type="button" data-lit={lit.includes(id) || undefined} data-traveller={id === traveller || undefined} onClick={() => onPick(id)}>
              <Logo bank={id} />
              <span>{short}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="legend">{banks.length} banks and wallets. Tap one to see what to send.</p>
    </div>
  );
}

function Waiting({ name }: { name?: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="waiting">
      <h2>Asking {name ?? "the bank"}</h2>
      <p data-on={slow || undefined}>Still waiting. Some banks take 20 seconds.</p>
    </div>
  );
}

const AGAIN = ["unreachable", "offline", "busy", "tooMany", "internal"];

function Result({ answer, at, example, card, onRetry, onClear }: Extract<View, { kind: "answer" }> & { card?: Card; onRetry: () => void; onClear: () => void }) {
  const retry = !answer.verified && AGAIN.includes(answer.code);
  // A phone in Ethiopia can open the page that we could not.
  const theirs = !answer.verified && answer.code === "unreachable" && card?.ethiopiaOnly;
  const next = <button key="next" type="button" className={`go ${theirs ? "clear" : "light"}`} onClick={retry ? onRetry : onClear}>{retry ? <><Again />Try again</> : "Check another"}</button>;
  const page = answer.bankPage?.startsWith("https:") && (
    <a key="page" className={`go ${theirs ? "light" : "clear"}`} href={answer.bankPage} target="_blank" rel="noreferrer">{theirs ? `Open at ${card.short}` : "Bank\u2019s page"}<Out /></a>
  );
  return (
    <div className="answer">
      <h2>{verdictOf(answer).word}</h2>
      <p className="say">{answer.verified ? "Is it your name, your amount, and from today?" : answer.error}</p>
      {answer.verified && <Slip receipt={answer} card={card} at={at} example={example} />}
      <div className="actions">{theirs ? [page, next] : [next, page]}</div>
    </div>
  );
}

/** What the bank says, as a receipt. First the three things a seller has to look at. */
function Slip({ receipt: { amount, currency, from, to, date, reference, note, beta }, card, at, example }: { receipt: Receipt; card?: Card; at: number; example?: boolean }) {
  const paid = whenPaid(date, card?.dates, at);
  return (
    <div className="slip">
      {example && <p className="example">An example, not a payment</p>}
      <dl>
        <div className="amount"><dt>Amount</dt><dd>{birr(amount ?? 0)} <small>{currency}</small></dd></div>
        <div className="big"><dt>Paid to</dt><dd>{to.name ?? "No name shown"}{to.account && <small>{to.account}</small>}</dd></div>
        <div className="big"><dt>Paid</dt><dd data-old={paid.old || undefined}>{paid.text}</dd></div>
        {from.name && <div><dt>From</dt><dd>{from.name}</dd></div>}
        {reference && <div><dt>Reference</dt><dd><CopyButton text={reference}><code>{reference}</code></CopyButton></dd></div>}
        {note && <div><dt>Note</dt><dd>{note}</dd></div>}
      </dl>
      {beta && <p className="fine">{card?.short} is new here. Compare this with the bank&rsquo;s own page.</p>}
    </div>
  );
}
