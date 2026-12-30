"use client";
import { useState } from "react";
import { CopyButton } from "./CopyButton";

/** Values and remarks get their own color. Names stay plain. */
const paint = (code: string) => code.split(/("[^"\n]*":?|(?:\/\/|#) .*)/).map((part, i) => (i % 2 === 0 || part.endsWith('":') ? part : part[0] === '"' ? <i key={i}>{part}</i> : <em key={i}>{part}</em>));

export function Code({ samples }: { samples: Record<string, string> }) {
  const names = Object.keys(samples);
  const [shown, setShown] = useState(names[0]);
  return (
    <div className="code">
      <div>
        {names.length > 1 ? names.map((name) => <button key={name} type="button" aria-pressed={name === shown} onClick={() => setShown(name)}>{name}</button>) : <span>{shown}</span>}
        <CopyButton text={samples[shown]}>Copy</CopyButton>
      </div>
      <pre tabIndex={0}><code>{paint(samples[shown])}</code></pre>
    </div>
  );
}
