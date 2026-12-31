"use client";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ask, birr, verdictOf, type Answer, type No, type Question } from "./ask";
import { Camera } from "./Camera";
import { Composer, type Wanted } from "./Composer";
import { closeKeyboard, copied, isTouch, memory, morph } from "./device";
import { examples } from "./examples";
import { lookAt, type Card, type Need } from "./recognize";
import { qrInImage, receiptInImage } from "./scan";
import { Stage, type View } from "./Stage";

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

export function Checker({ banks, children }: { banks: Card[]; children: React.ReactNode }) {
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string>();
  const [detail, setDetail] = useState("");
  const [wanted, setWanted] = useState<Wanted>({});
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<View>({ kind: "wall" });
  const [traveller, setTraveller] = useState<string>();
  const [camera, setCamera] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const run = useRef(0); // an answer to an older question no longer counts
  const pictured = useRef(false);

  const cardOf = (id?: string) => banks.find((bank) => bank.id === id);
  const look = lookAt(text, banks, picked);
  const bank = look.banks.length === 1 ? look.banks[0] : text ? undefined : cardOf(picked);

  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);

  /** Starts over with this text. */
  function change(text: string, goal?: Element) {
    pictured.current = false;
    setText(text);
    setDetail("");
    setWanted({});
    setNote("");
    setPhoto(undefined);
    setBusy(false);
    if (view.kind !== "wall") morph(() => setView({ kind: "wall" }), goal);
    return ++run.current;
  }

  function clear(goal?: Element) {
    change("", goal);
    setPicked(undefined);
    if (!isTouch()) field.current?.focus();
  }

  function show(view: View, bank?: string) {
    closeKeyboard();
    flushSync(() => setTraveller(bank));
    morph(() => setView(view), stage.current);
  }

  /** Asks the person for what is missing, or else the bank. */
  function check(receipt: string, bank = picked, digits = detail) {
    const { banks: [first, ...others], enough, need = wanted.bank === first ? wanted.need : undefined } = lookAt(receipt, banks, bank);
    if (others.length && !enough) return setWanted({ choices: [first, ...others] });
    const extra = digits || (first && need?.of === "receiver" ? memory.read(first.id) : "");
    // The question stays open, so that a wrong digit can be corrected.
    setWanted(need ? { bank: first, need } : {});
    setDetail(extra);
    if (!need || extra) void send({ receipt, bank, ...(pictured.current && { picture: true }), ...(need && { [need.phone ? "phone" : "account"]: extra }) }, others.length ? undefined : first?.id, need);
  }

  async function send(question: Question, known?: string, need?: Need) {
    const id = ++run.current;
    setNote("");
    setBusy(true);
    let asking = false;
    const start = () => { asking = true; show({ kind: "asking", bank: known }, known); };
    const timer = known ? void start() : setTimeout(start, 500);

    // The logo needs a moment to arrive before the answer does.
    const [reply] = await Promise.all([ask(question), pause(known ? 900 : 0)]);
    const { answer } = reply;
    clearTimeout(timer ?? undefined);
    if (id !== run.current) return;
    setBusy(false);
    if (!answer.verified && answer.field) {
      if (asking) morph(() => setView({ kind: "wall" }));
      return more(answer, !!need);
    }

    if (answer.verified && known && need?.of === "receiver" && question.account) memory.write(known, question.account);
    const result: View = { kind: "answer", ...reply };
    if (asking) morph(() => setView(result));
    else show(result, answer.bank);
    navigator.vibrate?.(answer.verified ? 40 : [50, 70, 50]);
  }

  /** The server did not ask the bank yet: something is missing. */
  function more({ field: missing, error, choices, bank }: No, again: boolean) {
    const card = cardOf(bank);
    const need = card?.forms.find((form) => (missing === "phone" ? form.phone : missing === "account" && form.digits));
    if (need) setWanted({ bank: card, need });
    else if (choices && choices.length < banks.length) return setWanted({ choices: banks.filter(({ id }) => choices.includes(id)) });
    if (!need || again) setNote(choices ? "The bank is not clear from this. Tap its logo." : error);
    if (!need && !choices) field.current?.focus();
  }

  /** A receipt that arrived whole is checked at once. */
  function take(receipt: string, sure = false, picture = false) {
    change(receipt);
    pictured.current = picture;
    if (sure || lookAt(receipt, banks, picked).banks.length) check(receipt, picked, "");
  }

  function pick(bank: string) {
    setPicked(bank === picked && !text ? undefined : bank);
    if (text.trim()) check(text, bank, "");
  }

  function fill(value: string) {
    setDetail(value);
    if (value.length === wanted.need?.digits) check(text, wanted.bank?.id, value);
  }

  async function read(file: Blob) {
    const id = change("");
    const say = (text: string) => { if (id === run.current) { setNote(text); setPhoto(undefined); } };
    setPhoto(URL.createObjectURL(file));
    try {
      const qr = await qrInImage(file);
      if (id !== run.current) return;
      if (qr) return take(qr, true);
      const found = await receiptInImage(file, banks);
      if (id !== run.current) return;
      if (!found) return say("No receipt number in this picture. Paste the reference instead.");
      take(found, true, true);
    } catch {
      say("This picture could not be opened. Try a screenshot, or paste the reference.");
    }
  }

  async function go() {
    if (busy) return;
    if (text.trim()) return check(text, wanted.bank?.id ?? picked);
    try {
      const found = await copied();
      if (found instanceof Blob) return void read(found);
      if (found) return take(found);
      setNote("Nothing is copied yet. Copy the SMS or the link first, or type the reference.");
    } catch {
      setNote("Hold the field and choose Paste, or type the reference.");
    }
    field.current?.focus();
  }

  async function play(kind: keyof typeof examples) {
    const id = change("");
    show({ kind: "asking", bank: "telebirr" }, "telebirr");
    await pause(1700);
    if (id === run.current) morph(() => setView({ kind: "answer", ...examples[kind](), example: true }));
  }

  return (
    <section className="hero" aria-label="Check a receipt">
      <div className="desk">
        {children}
        <Composer
          {...{ field, text, bank, wanted, detail, photo, busy, note }}
          onText={change} onTake={take} onPhoto={(file) => void read(file)} onDetail={fill} onPick={pick} onScan={() => setCamera(true)} onClear={() => clear()} onGo={() => void go()}
        />
        <p className="try">No receipt? See <button type="button" onClick={() => void play("real")}>a real one</button> or <button type="button" onClick={() => void play("fake")}>a fake one</button>.</p>
      </div>
      <div ref={stage} className="stage-room">
        <p className="hidden" role="status">{view.kind === "answer" && spoken(view.answer)}</p>
        <Stage view={view} banks={banks} lit={look.banks.length ? look.banks.map(({ id }) => id) : picked ? [picked] : []} traveller={traveller} onPick={pick} onRetry={() => check(text)} onClear={() => clear(document.body)} />
      </div>
      {camera && <Camera onRead={(text) => { setCamera(false); take(text, true); }} onClose={() => setCamera(false)} />}
    </section>
  );
}

const spoken = (a: Answer) => `${verdictOf(a).word}. ${a.verified ? `${birr(a.amount ?? 0)} ${a.currency} to ${a.to.name ?? "an unnamed receiver"}.` : a.error}`;
