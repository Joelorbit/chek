"use client";
import { useRef, useState } from "react";
import { ask, readAmount, stampFor, type Answer } from "./ask";
import { Camera } from "./Camera";
import { Printer, type Paper } from "./Printer";
import { qrInImage, referenceInImage } from "./scan";

export interface BankChoice {
  id: string;
  name: string;
  pattern?: string;
}

type Extra = { field: "bank" | "account" | "phone"; message: string; choices?: string[] };

export function Checker({ banks, children }: { banks: BankChoice[]; children: React.ReactNode }) {
  const [receipt, setReceipt] = useState("");
  const [expected, setExpected] = useState("");
  const [more, setMore] = useState<{ bank?: string; account?: string; phone?: string }>({});
  const [extra, setExtra] = useState<Extra | null>(null);
  const [note, setNote] = useState("");
  const [paper, setPaper] = useState<Paper>({ kind: "sample" });
  const [camera, setCamera] = useState(false);
  const run = useRef(0);
  const stage = useRef<HTMLDivElement>(null);
  const busy = paper.kind === "asking";

  const change = (text: string) => {
    setReceipt(text);
    setMore({});
    setExtra(null);
    setNote("");
  };

  async function submit(text: string, details = more) {
    if (!text.trim()) return setNote("Paste a receipt link or reference first.");
    const amount = readAmount(expected);
    if (amount === null) return setNote("The expected amount must be a number, such as 1250.50.");
    const id = ++run.current;
    setNote("");
    setPaper({ kind: "asking", id });
    const is = (query: string) => window.matchMedia(query).matches;
    if (is("(max-width: 900px)")) stage.current?.scrollIntoView({ behavior: is("(prefers-reduced-motion: reduce)") ? "auto" : "smooth" });
    const answer = await ask({ receipt: text, ...details });
    if (id !== run.current) return;

    const { field } = answer;
    if (field === "bank" || field === "account" || field === "phone") {
      setPaper({ kind: "sample" });
      return setExtra({ field, message: answer.error ?? "", choices: answer.choices });
    }
    setExtra(null);
    setPaper({ kind: "answer", id, answer, expected: amount });
  }

  function scanned(text: string) {
    setCamera(false);
    change(text);
    void submit(text, {});
  }

  async function photo(file: File | undefined) {
    if (!file) return;
    change("");
    setNote("Looking for a QR code in the photo.");
    try {
      const qr = await qrInImage(file);
      if (qr) return scanned(qr);
      setNote("No QR code. Reading the text, this can take a few seconds.");
      const found = await referenceInImage(file, banks.flatMap((b) => (b.pattern ? [new RegExp(b.pattern, "i")] : [])));
      if (!found) return setNote("No receipt number found in this photo. Paste the reference instead.");
      change(found);
      setNote("Read from the photo. O and 0 look alike: compare it with the photo, then ask the bank.");
    } catch {
      setNote("This photo could not be opened. Try a screenshot, or paste the reference.");
    }
  }

  return (
    <section className="counter">
      <div className="desk">
        {children}
        <form onSubmit={(e) => { e.preventDefault(); void submit(receipt); }}>
          <label htmlFor="receipt">Receipt link or reference</label>
          <textarea
            id="receipt" rows={2} value={receipt} spellCheck={false} autoCapitalize="off" autoComplete="off" maxLength={4096}
            aria-describedby="note" onChange={(e) => change(e.target.value)}
            onPaste={(e) => {
              const file = [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
              if (file) { e.preventDefault(); void photo(file); }
            }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void submit(receipt); } }}
          />

          {extra && <ExtraField key={extra.field} extra={extra} banks={banks} value={more[extra.field] ?? ""} onChange={(v) => setMore({ ...more, [extra.field]: v })} />}

          <div className="row">
            <button className="go" disabled={busy}>{busy ? "Asking the bank" : "Ask the bank"}</button>
            <label className="expect">
              <span>Amount you expect</span>
              <input inputMode="decimal" value={expected} onChange={(e) => setExpected(e.target.value)} placeholder="optional" />
            </label>
          </div>
          <div className="row tools">
            <label className="tool">
              Upload a photo
              <input type="file" accept="image/*" className="hidden" onChange={(e) => { void photo(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            <button type="button" className="tool" onClick={() => setCamera(true)}>Scan a QR code</button>
          </div>
          <p id="note" className="note" role="status">{note}</p>
        </form>
      </div>
      <div ref={stage} className="stage">
        <p className="hidden" role="status">{paper.kind === "answer" ? spoken(paper.answer, paper.expected) : ""}</p>
        <Printer paper={paper} />
      </div>
      {camera && <Camera onRead={scanned} onClose={() => setCamera(false)} />}
    </section>
  );
}

function ExtraField({ extra, banks, value, onChange }: { extra: Extra; banks: BankChoice[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="extra">
      <label htmlFor="extra">{extra.message}</label>
      {extra.field === "bank" ? (
        <select id="extra" autoFocus value={value} onChange={(e) => onChange(e.target.value)} required>
          <option value="">Choose the bank</option>
          {banks.filter((b) => !extra.choices || extra.choices.includes(b.id)).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      ) : (
        <input id="extra" autoFocus inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value)} required />
      )}
    </div>
  );
}

const spoken = (a: Answer, expected?: number) =>
  `${stampFor(a, expected).word}. ${a.amount !== undefined ? `${a.amount} ${a.currency ?? ""} to ${a.receiverName ?? "an unnamed receiver"}.` : (a.error ?? "")}`;
