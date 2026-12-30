"use client";
import { useEffect, useState } from "react";
import { Copy, Tick } from "./icons";

export function CopyButton({ text, children }: { text: string; children: React.ReactNode }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), 1600);
    return () => clearTimeout(timer);
  }, [done]);
  return (
    <button type="button" className="copy" onClick={() => navigator.clipboard?.writeText(text).then(() => setDone(true), () => {})}>
      {children}{done ? <Tick /> : <Copy />}<span className="hidden" role="status">{done && "Copied"}</span>
    </button>
  );
}
