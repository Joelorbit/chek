"use client";
import { useState } from "react";
import { Close, Paste, Picture, Scan } from "./icons";
import type { Card, Need } from "./recognize";
import { Logo } from "./Seal";

/** The one thing chek still has to know. */
export interface Wanted {
  bank?: Card;
  need?: Need;
  choices?: Card[];
}

interface Props {
  field: React.RefObject<HTMLTextAreaElement | null>;
  text: string;
  bank?: Card;
  wanted: Wanted;
  detail: string;
  /** A picture that is being read. */
  photo?: string;
  busy: boolean;
  note: string;
  onText: (text: string) => void;
  onTake: (text: string) => void;
  onPhoto: (file: Blob) => void;
  onDetail: (detail: string) => void;
  onPick: (bank: string) => void;
  onScan: () => void;
  onClear: () => void;
  onGo: () => void;
}

const pictureIn = (data: DataTransfer) => [...data.files].find((file) => file.type.startsWith("image/"));

export function Composer({ field, text, bank, wanted, detail, photo, busy, note, onText, onTake, onPhoto, onDetail, onPick, onScan, onClear, onGo }: Props) {
  const [over, setOver] = useState(false);
  const empty = !text.trim();

  function paste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const picture = pictureIn(e.clipboardData);
    const { selectionStart, selectionEnd } = e.currentTarget;
    const pasted = e.clipboardData.getData("text").trim();
    if (!picture && (!pasted || selectionEnd - selectionStart < text.length)) return; // added to what is there
    e.preventDefault();
    if (picture) onPhoto(picture);
    else onTake(pasted);
  }

  return (
    <form
      className="composer" data-over={over || undefined}
      onSubmit={(e) => { e.preventDefault(); onGo(); }}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); const picture = pictureIn(e.dataTransfer); if (picture) onPhoto(picture); else onTake(e.dataTransfer.getData("text")); }}
    >
      <div className="field">
        {/* eslint-disable-next-line @next/next/no-img-element -- a picture from this device */}
        {photo && <span className="photo"><img src={photo} alt="" /></span>}
        <textarea
          ref={field} id="receipt" rows={2} data-long={text.length > 110 || undefined} value={text} maxLength={8192} spellCheck={false} autoCapitalize="off" autoComplete="off" autoCorrect="off" enterKeyHint="go"
          aria-label="Receipt link, SMS or reference" aria-describedby="note"
          placeholder={photo ? "Reading your picture" : bank ? `${bank.short} link, SMS${bank.example ? ` or a reference like ${bank.example}` : " or QR code"}` : "Paste the link, the SMS or the reference"}
          onChange={(e) => onText(e.target.value)}
          onPaste={paste}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form!.requestSubmit(); } }}
        />
        {!empty && <button type="button" className="wipe" aria-label="Clear" onClick={onClear}><Close /></button>}
      </div>

      {(wanted.choices || wanted.need) && (
        <div className="wanted" key={wanted.choices ? "bank" : wanted.bank?.id}>
          <div>{wanted.choices ? <Choices banks={wanted.choices} onPick={onPick} /> : <Detail need={wanted.need!} bank={wanted.bank} value={detail} onChange={onDetail} />}</div>
        </div>
      )}

      <div className="bar">
        {bank ? (
          <p className="known"><Logo bank={bank.id} />{bank.short}{empty && <button type="button" aria-label={`Not ${bank.short}`} onClick={onClear}><Close /></button>}</p>
        ) : (
          <>
            <label className="tool">
              <Picture />Screenshot
              <input type="file" accept="image/*" className="hidden" onChange={(e) => { const [file] = e.target.files ?? []; if (file) onPhoto(file); e.target.value = ""; }} />
            </label>
            <button type="button" className="tool" onClick={onScan}><Scan />Scan QR</button>
          </>
        )}
        <button className="go" disabled={busy} data-busy={busy || undefined}>{busy ? "Asking" : empty ? <><Paste />Paste</> : "Check"}</button>
      </div>
      <p id="note" className="note" role="status">{note}</p>
    </form>
  );
}

const Choices = ({ banks, onPick }: { banks: Card[]; onPick: (bank: string) => void }) => (
  <fieldset>
    <legend>Which bank is it from?</legend>
    <div className="choices">{banks.map(({ id, short }) => <button key={id} type="button" onClick={() => onPick(id)}><Logo bank={id} />{short}</button>)}</div>
  </fieldset>
);

function Detail({ need: { digits, of, phone }, bank, value, onChange }: { need: Need; bank?: Card; value: string; onChange: (value: string) => void }) {
  return phone ? (
    <label>
      The payer&rsquo;s phone number
      <input type="tel" autoFocus required autoComplete="off" placeholder="0911 23 45 67" value={value} onChange={(e) => onChange(e.target.value)} />
      <small>Paste the whole SMS or the link instead, and nothing else is needed.</small>
    </label>
  ) : (
    <label>
      {of === "receiver" ? `Last ${digits} digits of your own ${bank?.short} account` : `Last ${digits} digits of the payer's account`}
      <input
        className="digits" style={{ "--digits": digits, "--at": Math.min(value.length, digits! - 1) } as React.CSSProperties} autoFocus required minLength={digits} inputMode="numeric" autoComplete="off" value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(-digits!))}
      />
      <small>{of === "receiver" ? "Only once: this device remembers them." : `${bank?.short} finds nothing without them. The SMS, the link and the QR code have them inside: with those, nothing else is needed.`}</small>
    </label>
  );
}
