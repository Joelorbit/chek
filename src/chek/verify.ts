/** Asks the bank, then lets nothing through that the bank did not clearly confirm. */
import type { Read } from "./banks/bank";
import type { Found } from "./input/read";
import { ask, askPatiently, BadCertificate } from "./net/fetch";
import { askRelay, relayUrl } from "./relay";
import { failed } from "./text/status";
import { clean } from "./text/value";
import { refuse, type Answer, type Code } from "./types";

const SAYS: Partial<Record<Code, (bank: string) => string>> = {
  notFound: (bank) => `${bank} has no receipt with this reference. Check every letter and digit.`,
  mismatch: (bank) => `The receipt ${bank} has is not the one you sent.`,
  unreadable: (bank) => `${bank} answered, but chek could not find a complete receipt in it. Open it yourself.`,
  unreachable: (bank) => `chek could not reach ${bank} right now. Try again, or open the receipt yourself.`,
};
const ABROAD = (bank: string) =>
  `${bank} only answers inside Ethiopia, and chek could not reach it from here. Open the receipt yourself: is the amount right, is it paid to you, is the date today?`;

/** "ab 12" is "AB12", and "0042" is "42". */
const plain = (ref: string) => ref.replace(/\s/g, "").toUpperCase().replace(/^0+(?=\d+$)/, "");

async function askBank({ bank, source, ask: what }: Found, relay: string | null): Promise<Read> {
  if (bank.ethiopiaOnly && relay) return askRelay(relay, bank.id, what.ref);
  if (bank.ethiopiaOnly && process.env.VERCEL) return "unreachable"; // it has no servers in Ethiopia
  const page = await (bank.ethiopiaOnly ? askPatiently : ask)(`https://${source.host}${source.path(what)}`, source);
  if (page.status >= 200 && page.status < 300) return source.read(page.body, what);
  return source.onError?.(page.status, page.body) ?? (page.status === 404 ? "notFound" : "unreachable");
}

async function lookUp(found: Found, relay: string | null): Promise<Answer> {
  const { bank, source, ask: what } = found;
  const about = { bank: bank.id, bankName: bank.name, bankPage: source.page?.(what) ?? `https://${source.host}${source.path(what)}` };
  const no = (code: Code, error?: string) =>
    refuse(code, error ?? (code === "unreachable" && bank.ethiopiaOnly ? ABROAD : SAYS[code]!)(bank.short), about);

  let said: Read;
  try {
    said = await askBank(found, relay);
  } catch (error) {
    return no("unreachable", error instanceof BadCertificate ? error.message : source.down);
  }
  if (typeof said === "string") return no(said, said === "unreachable" ? source.down : undefined);
  if (Array.isArray(said)) return no(...said);

  const fields = clean(said);
  if (source.printed !== false) {
    if (!fields.reference) return no("unreadable");
    if (plain(fields.reference) !== plain(source.printed?.(what.ref) ?? what.ref)) return no("mismatch");
  }
  if (failed(fields.status)) return no("notPaid", `${bank.short} has this receipt, but the payment did not go through: "${fields.status}".`);
  if (!fields.amount || !(fields.from.name || fields.to.name || fields.to.account)) return no("unreadable");
  if (what.amount !== undefined && Math.abs(what.amount - fields.amount) > 0.009) return no("mismatch", `The QR code says ${what.amount}, but ${bank.short} says ${fields.amount}.`);
  return { verified: true, ...about, ...fields, ...(bank.beta && { beta: true }) };
}

export async function verify(found: Found, relay = relayUrl()): Promise<Answer> {
  const answer = await lookUp(found, relay);
  const { payerAccount } = found.ask;
  if (answer.verified || answer.code !== "notFound" || !payerAccount) return answer;
  // Abyssinia keeps some receipts under the account that paid.
  const second = await lookUp({ ...found, ask: { ...found.ask, account: payerAccount } }, relay);
  return second.verified ? second : answer;
}
