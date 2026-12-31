/** Asks the bank, then lets nothing through that the bank did not clearly confirm. */
import type { Read } from "./banks/bank";
import type { Found } from "./input/read";
import { ask, askPatiently, BadCertificate } from "./net/fetch";
import { askRelay, relayUrl } from "./relay";
import { failed } from "./text/status";
import { clean } from "./text/value";
import { refuse, type Answer, type Code, type Refusal } from "./types";

const SAYS: Partial<Record<Code, (bank: string) => string>> = {
  notFound: (bank) => `${bank} has no receipt with this reference. Check every letter and digit.`,
  mismatch: (bank) => `The receipt ${bank} has is not the one you sent.`,
  unreadable: (bank) => `${bank} answered, but there was no complete receipt in it. Open it yourself.`,
  unreachable: (bank) => `${bank} could not be reached right now. Try again, or open the receipt yourself.`,
  busy: (bank) => `${bank} is getting too many questions right now. Try again in a minute.`,
};
const ABROAD = (bank: string) =>
  `${bank} only answers inside Ethiopia and could not be reached from here. Open the receipt yourself: is the amount right, is it paid to you, is the date today?`;

/** "ab 12" is "AB12", and "0042" is "42". */
const plain = (ref: string) => ref.replace(/\s/g, "").toUpperCase().replace(/^0+(?=\d+$)/, "");

async function askBank({ bank, source, ask: what }: Found, relay: string | null): Promise<Read> {
  if (bank.ethiopiaOnly && relay) return askRelay(relay, bank.id, what.ref);
  if (bank.ethiopiaOnly && process.env.VERCEL) return "unreachable"; // it has no servers in Ethiopia
  const page = await (bank.ethiopiaOnly ? askPatiently : ask)(`https://${source.host}${source.path(what)}`, source);
  if (page.status >= 200 && page.status < 300) return source.read(page.body, what);
  return source.onError?.(page.status, page.body) ?? (page.status === 404 ? "notFound" : page.status === 429 ? "busy" : "unreachable");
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

/** Asks everywhere at once. The first in the list that has the receipt counts, and "not found" only when all of them say it. */
export async function verify(found: Found[], relay = relayUrl()): Promise<Answer | undefined> {
  const asked = found.map((one) => lookUp(one, relay));
  for (const answer of asked) answer.catch(() => {}); // one that nobody waits for any more may still fail
  const noes: Refusal[] = [];
  for (const answer of asked) {
    const said = await answer;
    if (said.verified) return said;
    noes.push(said);
  }
  return noes.find(({ code }) => code !== "notFound") ?? noes[0];
}
