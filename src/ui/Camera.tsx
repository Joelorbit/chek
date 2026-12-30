"use client";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { qrInFrame } from "./scan";

/** Full-screen QR scanner. Frames never leave the phone. */
export function Camera({ onRead, onClose }: { onRead: (text: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState("");

  const read = useEffectEvent(onRead);

  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer = 0;
    let stopped = false;
    dialog.current?.showModal();

    const look = async () => {
      const v = video.current;
      const text = v && v.videoWidth > 0 ? await qrInFrame(v).catch(() => null) : null;
      if (stopped) return;
      if (text) read(text);
      else timer = window.setTimeout(look, 180);
    };
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } } });
        if (stopped || !video.current) return stream.getTracks().forEach((t) => t.stop());
        video.current.srcObject = stream;
        await video.current.play();
        look();
      } catch {
        if (!stopped) setProblem("The camera is blocked or missing. Allow it in your browser, or upload a photo instead.");
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <dialog ref={dialog} className="camera" onClose={onClose} aria-label="Scan a receipt QR">
      <video ref={video} playsInline muted />
      <p role="status">{problem || "Hold the receipt's QR code in front of the camera."}</p>
      <button type="button" className="go" onClick={() => dialog.current?.close()}>Close camera</button>
    </dialog>
  );
}
