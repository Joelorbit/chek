/** eBirr runs the wallets of several banks, each in its own folder. KAAFI is one of them under its own name. */
import { htmlRows } from "../text/html";
import { byCell } from "../text/labels";
import type { Bank, Read } from "./bank";

// The colons matter: further down, a second table says "Receipt No." and "Payment date" again.
const labels = byCell({
  date: "DATE:", reference: "RECEIPT NO:", amount: "AMOUNT:",
  from: "Sender Name", fromAccount: "Sender Ebirr no",
  to: "Receiver Name", toAccount: "Receiver Account/Mobile",
  status: "transaction status", note: "Payment Reason",
});

function read(body: Buffer): Read {
  const rows = htmlRows(String(body));
  if (rows.some(([title]) => title === "Not Found Page")) return "notFound";
  const f = labels(rows);
  return f?.reference ? { ...f, reference: f.reference.replace(/\s/g, "") } : "unreadable";
}

function wallet(id: string, name: string, short: string, example: string, folders: string): Bank {
  return {
    id, name, short, example,
    beta: true,
    hint: "Send the whole receipt.ebirr.com link.",
    guess: new RegExp(`^(?:${folders})/`, "i"),
    sites: ["receipt.ebirr.com"],
    link(url) {
      const [, folder, token] = /^\/([a-z]+)\/([^/]+)\/?$/i.exec(url.pathname) ?? [];
      return folders.split("|").includes(folder?.toLowerCase()) ? { ref: `${folder.toLowerCase()}/${token}` } : null;
    },
    sources: [{ ref: new RegExp(`^(?:${folders})/[\\w-]{4,128}$`), host: "receipt.ebirr.com", path: ({ ref }) => `/${ref}`, printed: false, read }],
  };
}

export const ebirr = wallet("ebirr", "eBirr", "eBirr", "nib/made0up1", "nib|wegagen|ahadu|coopay");
export const kaafi = wallet("kaafi", "KAAFI Microfinance", "KAAFI", "kaafimf/MadeUpReceipt00000001", "kaafimf");
