/** A web page as a person reads it: rows of cells. */
import { tidy } from "./value";

/** What holds text that nobody sees, and how each of them ends. */
const UNSEEN = [
  [/^!--/, /-->/],
  [/^script\b/i, /^\/script[^>]*>/i],
  [/^style\b/i, /^\/style[^>]*>/i],
];
const ENDS_CELL = /^\/t[dh]$/;
const ENDS_ROW = /^(?:br|\/(?:title|tr|table|div|p|li|h\d))$/;
const SIGNS = new Map(Object.entries({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }));

/** Decoded once: "&amp;lt;" is the text "&lt;", not "<". */
const decode = (text: string) =>
  text.replace(/&(\w{2,4}|#\d{1,7}|#x[\da-f]{1,6});/gi, (written, sign: string) => {
    if (sign[0] !== "#") return SIGNS.get(sign.toLowerCase()) ?? written;
    const code = Number(sign.slice(1).replace(/^x/i, "0x"));
    return code > 0x10ffff ? written : String.fromCodePoint(code);
  });

/** Tags are taken out first and signs decoded last, so what somebody typed stays inside its own cell. */
export function htmlRows(html: string): string[][] {
  const [start, ...pieces] = html.split("<"); // every piece begins with a tag
  const rows: string[][] = [[]];
  let cell = start;
  let until: RegExp | undefined;

  const endCell = () => {
    const text = tidy(decode(cell));
    if (text) rows.at(-1)!.push(text);
    cell = "";
  };

  for (const [i, piece] of pieces.entries()) {
    until ??= UNSEEN.find(([begin]) => begin.test(piece))?.[1];
    if (until) {
      const end = until.exec(piece);
      if (!end) continue;
      cell += piece.slice(end.index + end[0].length);
      until = undefined;
      continue;
    }
    const close = piece.indexOf(">");
    if (close < 0) {
      // "a < b" is text. A tag without an end is not, and neither is the place where a page was cut off.
      if (/^[^a-z/!]/i.test(piece) && i < pieces.length - 1) cell += `<${piece}`;
      continue;
    }
    const tag = /^\/?\w*/.exec(piece)![0].toLowerCase();
    if (ENDS_CELL.test(tag)) endCell();
    else if (ENDS_ROW.test(tag)) { endCell(); rows.push([]); }
    else cell += " ";
    cell += piece.slice(close + 1);
  }
  endCell();
  return rows.filter((row) => row.length);
}
