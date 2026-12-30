/** The text of a receipt that comes as a file. "" when there is none to read. */
import { htmlRows } from "./html";
import { tidy } from "./value";

const isPdf = (body: Buffer) => body.subarray(0, 1024).includes("%PDF-");

async function extract(body: Buffer, positioned: boolean): Promise<string> {
  if (!isPdf(body)) return "";
  const { getDocumentProxy, extractText, extractTextItems } = await import("unpdf");
  try {
    const doc = await getDocumentProxy(new Uint8Array(body), { isEvalSupported: false });
    try {
      if (doc.numPages > 4) return "";
      return positioned
        ? tidy((await extractTextItems(doc)).items.map(asRead).join(" "))
        : tidy((await extractText(doc, { mergePages: true })).text);
    } finally {
      await doc.destroy();
    }
  } catch {
    return "";
  }
}

export const pdfText = (body: Buffer) => extract(body, false);
export const pdfAsRead = (body: Buffer) => extract(body, true);

type Piece = { str: string; x: number; y: number; width: number };

/** Pieces of text as a person reads them: line by line, and from the left. */
function asRead(pieces: Piece[]): string {
  let line = 0;
  let top = Infinity;
  const placed = pieces.filter((piece) => piece.str.trim()).sort((a, b) => b.y - a.y).map((piece) => {
    if (top - piece.y > 3) [line, top] = [line + 1, piece.y];
    return { ...piece, line, end: piece.x + piece.width };
  }).sort((a, b) => a.line - b.line || a.x - b.x);

  return placed.map((piece, i) => {
    const before = placed[i - 1];
    const joined = before?.line === piece.line && piece.x <= before.end + 0.5;
    return joined ? piece.str : ` ${piece.str}`;
  }).join("");
}

/** Some banks send a PDF one day and a web page the next. */
export const receiptText = async (body: Buffer, read = pdfText) =>
  isPdf(body) ? read(body) : htmlRows(String(body)).flat().join(" ");
