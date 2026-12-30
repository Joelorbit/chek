/** When a payment was made, from the many ways banks write it. */
import type { Bank } from "../banks/bank";

/** The earliest and latest moment (ms) a printed date can mean: a receipt without a time means its whole day. */
export interface PaidAt {
  start: number;
  end: number;
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const MONTHS = "janfebmaraprmayjunjulaugsepoctnovdec";

const TIME = String.raw`(?<h>\d{1,2}):(?<min>\d\d)(?::(?<s>\d\d)(?:\.\d{1,9})?)?(?: ?(?<half>[ap]m))?`;
const FORMS = [
  String.raw`(?<y>\d{4})-(?<m>\d\d)-(?<d>\d\d)(?:[T ]${TIME}(?: ?(?<zone>Z|UTC|GMT|EAT|[+-]\d\d:?\d\d)(?: EAT)?)?)?`,
  String.raw`(?<a>\d{1,2})(?<sep>[-/])(?<b>\d{1,2})\k<sep>(?<y>\d{4}|\d\d)(?:,? ${TIME})?`,
  String.raw`(?<month>[a-z]{3})[a-z]* (?<d>\d{1,2}), (?<y>\d{4})(?:,? ${TIME})?`,
  String.raw`(?<d>\d{1,2})-(?<month>[a-z]{3})-(?<y>\d{4})`,
  String.raw`[a-z]{3} (?<month>[a-z]{3}) (?<d>\d{1,2}) ${TIME} (?<zone>EAT|UTC|GMT) (?<y>\d{4})`,
].map((form) => new RegExp(`^${form}$`, "i"));

/** Banks write Addis Ababa time unless they say otherwise. */
function minutesFromUtc(zone = "EAT"): number {
  if (/^eat$/i.test(zone)) return 180;
  const [, sign, hours, minutes] = /^([+-])(\d\d):?(\d\d)$/.exec(zone) ?? [];
  return sign ? Number(sign + 1) * (Number(hours) * 60 + Number(minutes)) : 0;
}

export function parseBankDate(text = "", order?: Bank["dates"]): PaidAt | null {
  const line = text.replace(/\s+/g, " ").trim();
  const g = line.length > 60 ? undefined : FORMS.map((form) => form.exec(line)?.groups).find(Boolean);
  if (!g || (g.a && !order)) return null;

  const year = Number(g.y.length === 2 ? `20${g.y}` : g.y);
  const month = g.month ? MONTHS.indexOf(g.month.toLowerCase()) / 3 + 1 : Number(g.m ?? (order === "dmy" ? g.b : g.a));
  const day = Number(g.d ?? (order === "dmy" ? g.a : g.b));
  const midnight = new Date(Date.UTC(year, month - 1, day));
  if (year < 2000 || year > 2100 || midnight.getUTCMonth() !== month - 1 || midnight.getUTCDate() !== day) return null;

  const start = midnight.getTime() - minutesFromUtc(g.zone) * MINUTE;
  if (!g.h) return { start, end: start + DAY - 1 };

  let hours = Number(g.h);
  const half = g.half?.toLowerCase();
  // "14:20 PM" is on real receipts. "14:20 AM" cannot be read.
  if (hours > 23 || Number(g.min) > 59 || Number(g.s ?? 0) > 59 || (half === "am" && hours > 12)) return null;
  if (half && hours <= 12) hours = (hours % 12) + (half === "pm" ? 12 : 0);
  const at = start + (hours * 60 + Number(g.min)) * MINUTE + Number(g.s ?? 0) * 1000;
  return { start: at, end: at + (g.s ? 1000 : MINUTE) - 1 };
}
