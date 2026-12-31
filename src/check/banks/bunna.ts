/** Bunna International Bank. The link holds a code; the number printed on the receipt finds nothing. */
import { day, json, mask, obj, str } from "../text/value";
import type { Ask, Bank, Read } from "./bank";

function read(body: Buffer): Read {
  const answer = obj(json(body));
  const status = str(answer.status)?.toUpperCase();
  if (status === "FAILURE") return "notFound";
  const r = obj(answer.receipt);
  if (status !== "SUCCESS" || !str(r.tranId)) return "unreadable";
  return {
    reference: r.tranId, amount: r.amount, currency: r.currency, date: day(r.tranDate),
    from: r.drAccountName, fromAccount: r.drAccount,
    to: r.crAccountName, toAccount: mask(r.crAccount),
  };
}

/** The code in "#/{code}" or "#/receipt/{code}", as plain base64 whatever way it was copied. */
function link(url: URL): Ask | null {
  const code = url.hash.replace(/^#\/?(?:receipt(?:-v2)?\/)?/i, "").replace(/%2B|%20/gi, "+").replace(/%2F/gi, "/").replace(/%3D/gi, "=");
  return /^[\w+/-]{20,344}={0,2}$/.test(code) ? { ref: Buffer.from(code, "base64").toString("base64") } : null;
}

export const bunna: Bank = {
  id: "bunna",
  name: "Bunna International Bank",
  short: "Bunna",
  beta: true,
  ethiopiaOnly: true,
  lacks: ["time"],
  hint: "The reference on the receipt is not enough here. Send the whole link, or scan the QR code.",
  sites: ["online.bunnabanksc.com"],
  link,
  sources: [{
    ref: /^(?:[A-Za-z0-9+/]{4}){5,85}(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/,
    host: "online.bunnabanksc.com",
    path: ({ ref }) => `/st_backend/api/v1/advice?data=${encodeURIComponent(ref)}`,
    page: ({ ref }) => `https://online.bunnabanksc.com/receipt/#/${encodeURIComponent(ref)}`,
    headers: { Accept: "application/json" },
    printed: false,
    read,
  }],
};
