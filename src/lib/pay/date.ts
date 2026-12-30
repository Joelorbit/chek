/**
 * When a payment was made, from the date text each bank prints.
 *
 * Banks print local time (Ethiopia, UTC+3, no daylight saving) in a dozen
 * formats. A format this file does not know gives null, and the payment is
 * then not accepted: a wrong guess (01/10 as January or October) would let an
 * old receipt through.
 */
const ADDIS_OFFSET_MIN = 180;
const MIN = 60_000;

export interface PaidAt {
  /** Earliest and latest instant (ms) the printed text can mean. */
  start: number;
  end: number;
  precision: "second" | "minute" | "day";
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Day/month order for banks that print slashes. No entry: slashes are refused. */
const SLASH_ORDER: Readonly<Record<string, "dmy" | "mdy">> = {
  cbe: "mdy",
  boa: "dmy",
  abay: "dmy",
  siinqee: "dmy",
};

function build(y: number, mo: number, d: number, time: string | undefined, offsetMin = ADDIS_OFFSET_MIN): PaidAt | null {
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const midnight = Date.UTC(y, mo - 1, d);
  const check = new Date(midnight);
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;

  if (!time) {
    const start = midnight - offsetMin * MIN;
    return { start, end: start + 24 * 60 * MIN - 1, precision: "day" };
  }
  const t = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?\s*(am|pm)?$/i.exec(time.trim());
  if (!t) return null;
  let h = Number(t[1]);
  const m = Number(t[2]);
  const s = t[3] === undefined ? 0 : Number(t[3]);
  const half = t[4]?.toLowerCase();
  if (h > 23 || m > 59 || s > 59) return null;
  // "10:20 AM" is 12-hour; "14:20 PM" is seen on receipts and means 14:20.
  if (half && h <= 12) h = (h % 12) + (half === "pm" ? 12 : 0);
  else if (half === "am") return null;
  const start = midnight + (h * 60 + m - offsetMin) * MIN + s * 1000;
  return t[3] === undefined
    ? { start, end: start + MIN - 1, precision: "minute" }
    : { start, end: start + 999, precision: "second" };
}

function offsetOf(zone: string | undefined): number | null {
  if (!zone) return ADDIS_OFFSET_MIN;
  if (/^z$|^utc$|^gmt$/i.test(zone)) return 0;
  if (/^eat$/i.test(zone)) return ADDIS_OFFSET_MIN;
  const m = /^([+-])(\d{2}):?(\d{2})$/.exec(zone);
  if (!m) return null;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}

export function parseBankDate(raw: string | undefined, bankCode: string): PaidAt | null {
  if (!raw || raw.length > 60) return null;
  const s = raw.replace(/[\s\u00a0\u202f]+/g, " ").trim();
  const TIME = "(\\d{1,2}:\\d{2}(?::\\d{2}(?:\\.\\d{1,9})?)?(?: ?[ap]m)?)";
  let m: RegExpExecArray | null;

  // 2026-10-01, 2026-10-01 09:15[:30] [AM], 2026-10-01T09:15:00+03:00, 2026-05-07 13:09:25 +0300 EAT
  m = new RegExp(`^(\\d{4})-(\\d{2})-(\\d{2})(?:[T ]${TIME}(?: ?(Z|UTC|GMT|EAT|[+-]\\d{2}:?\\d{2})(?: EAT)?)?)?$`, "i").exec(s);
  if (m) {
    const offset = offsetOf(m[5]);
    return offset === null ? null : build(+m[1], +m[2], +m[3], m[4], offset);
  }
  // 01-10-2026 14:05:00 (Telebirr: day first)
  m = new RegExp(`^(\\d{2})-(\\d{2})-(\\d{4})(?: ${TIME})?$`, "i").exec(s);
  if (m) return bankCode === "telebirr" ? build(+m[3], +m[2], +m[1], m[4]) : null;
  // 5/20/2026, 7:29:00 PM or 01/10/2026 14:05:00
  m = new RegExp(`^(\\d{1,2})/(\\d{1,2})/(\\d{4}|\\d{2})(?:,? ${TIME})?$`, "i").exec(s);
  if (m) {
    const order = Object.hasOwn(SLASH_ORDER, bankCode) ? SLASH_ORDER[bankCode] : undefined;
    if (!order) return null;
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return order === "dmy" ? build(y, +m[2], +m[1], m[4]) : build(y, +m[1], +m[2], m[4]);
  }
  // Oct 3, 2026, 9:05 AM
  m = new RegExp(`^([A-Za-z]{3})[a-z]* (\\d{1,2}), (\\d{4})(?:,? ${TIME})?$`, "i").exec(s);
  if (m) return build(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2], m[4]);
  // 14-Sep-2026
  m = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(s);
  if (m) return build(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1], undefined);
  // Tue Jun 17 17:59:39 EAT 2025
  m = /^[A-Za-z]{3} ([A-Za-z]{3}) (\d{1,2}) (\d{2}:\d{2}:\d{2}) (EAT|UTC|GMT) (\d{4})$/.exec(s);
  if (m) return build(+m[5], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2], m[3], offsetOf(m[4]) ?? 0);
  return null;
}
