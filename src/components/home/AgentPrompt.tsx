"use client";

import { useState } from "react";
import { Icon, CodeIcon, CopyCheckIcon } from "@/components/Icon";

/**
 * Copies a prompt that lets a coding agent (Claude Code, Cursor, ...) do the
 * integration. Built at click time from window.location.origin so it is
 * correct on whatever domain the visitor arrived on.
 */
function buildPrompt(origin: string): string {
  return `Verify an Ethiopian bank receipt with chek. It is free, needs no signup, and no API key.

1. Read ${origin}/llms.txt. It documents every endpoint, bank code and reference format.
2. POST ${origin}/api/verify with a JSON body:
     {"bank": "cbe", "reference": "https://mbreciept.cbe.com.et/<receipt-id>"}
   A receipt link or Receipt ID is enough for most banks. accountNumber is
   needed only for boa and for older CBE receipts that show just an FT
   reference. GET ${origin}/api/banks lists each bank's formats, current first.
3. Use the response:
     result.verified        the answer; true means the bank's own record confirms this receipt
     result.decodedOnly     true for a BOA QR the bank could not confirm: treat as NOT verified
     result.amount          amount in ETB
     result.senderName      who paid
     result.receiverName    who was paid
     result.sourceUrl       the public bank endpoint that produced this
   Telebirr and M-Pesa block cloud servers: chek.shees.pro.et answers them with a 502
   and a fallbackUrl (the official receipt page). Send the user there to check
   the amount, receiver and date; never treat it as verified.
4. To accept a payment, also send "order": {"amount": 1250.5,
   "after": "<order creation time, ISO 8601 with offset>",
   "to": {"name": "<my account name>", "account": "<my full account number>"}}
   from my own records. Release goods only when result.paid is true, and save
   result.receiptId in a UNIQUE column so a receipt cannot be used twice.
5. To reconcile many receipts, POST ${origin}/api/verify/batch with
   {"receipts": [{...}, ...]}, up to 20 per call.
6. GET ${origin}/api/health reports per-bank latency if a check is slow.

Source: https://github.com/Joelorbit/chek`;
}

export function AgentPrompt() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(buildPrompt(window.location.origin));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* clipboard blocked */
    }
  };
  return (
    <div className="hp-agent">
      <button type="button" onClick={copy} className="hp-agent-btn">
        <Icon icon={copied ? CopyCheckIcon : CodeIcon} size={16} color={copied ? "var(--green-dark)" : "var(--ink-2)"} />
        {/* The label says what the click does; no hint line under it. */}
        <span aria-live="polite">{copied ? "Copied: paste it into your coding agent" : "Copy a prompt for your coding agent"}</span>
      </button>
    </div>
  );
}
