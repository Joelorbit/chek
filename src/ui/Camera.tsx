"use client";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { qrInFrame } from "./scan";

const PAUSE = 180;

/** Films until it sees a QR code, or until the camera is closed. */
async function film(screen: HTMLVideoElement, closed: AbortSignal): Promise<string | undefined> {
  const camera = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, facingMode: "environment" } });
  const stop = () => camera.getTracks().forEach((track) => track.stop());
  if (closed.aborted) return void stop();
  closed.addEventListener("abort", stop);

  screen.srcObject = camera;
  await screen.play();
  while (!closed.aborted) {
    const text = screen.videoWidth ? await qrInFrame(screen).catch(() => undefined) : undefined;
    if (text) return text;
    await new Promise((next) => setTimeout(next, PAUSE));
  }
}

/** A QR scanner over the whole screen. What the camera sees never leaves the phone. */
export function Camera({ onRead, onClose }: { onRead: (text: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const screen = useRef<HTMLVideoElement>(null);
  const [blocked, setBlocked] = useState(false);
  const read = useEffectEvent(onRead);

  useEffect(() => {
    const open = new AbortController();
    dialog.current!.showModal();
    film(screen.current!, open.signal).then(
      (text) => { if (text && !open.signal.aborted) read(text); },
      () => { if (!open.signal.aborted) setBlocked(true); },
    );
    return () => open.abort();
  }, []);

  return (
    <dialog ref={dialog} className="camera" onClose={onClose} aria-label="Scan a receipt QR">
      <div><video ref={screen} muted playsInline /></div>
      <p role="status">{blocked ? "chek cannot use the camera. Allow it in your browser, or upload a screenshot instead." : "Hold the receipt's QR code in front of the camera."}</p>
      <button type="button" className="go" onClick={() => dialog.current?.close()}>Close camera</button>
    </dialog>
  );
}
