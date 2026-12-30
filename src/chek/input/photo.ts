/**
 * Finds the receipt in a screenshot: the QR code first, then the printed text.
 * What it finds is only a question for the bank. A misread letter ends in "not found".
 */
import path from "node:path";
import jpeg from "jpeg-js";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { createWorker } from "tesseract.js";
import { referenceInText } from "./text";

const MAX_PIXELS = 16_000_000;
const READ_MS = 20_000;
const MAX_WAITING = 3;

export type PhotoRead = { receipt: string; from: "qr" | "text" } | { problem: "not-a-picture" | "nothing-found" | "busy" };

export async function readPhoto(base64: string): Promise<PhotoRead> {
  const file = Buffer.from(base64.replace(/^data:image\/\w+;base64,/, ""), "base64");
  const picture = decode(file);
  if (!picture) return { problem: "not-a-picture" };
  const qr = jsQR(new Uint8ClampedArray(picture.data.buffer, picture.data.byteOffset, picture.data.length), picture.width, picture.height);
  if (qr?.data) return { receipt: qr.data, from: "qr" };

  const text = await readText(file);
  if (text === null) return { problem: "busy" };
  const receipt = referenceInText(text);
  return receipt ? { receipt, from: "text" } : { problem: "nothing-found" };
}

/** The size is checked before anything is unpacked, so a small file cannot fill the memory. */
function decode(file: Buffer): { data: Uint8Array; width: number; height: number } | null {
  try {
    if (file.length > 33 && file.readUInt32BE(0) === 0x89504e47) {
      return file.readUInt32BE(16) * file.readUInt32BE(20) <= MAX_PIXELS ? PNG.sync.read(file) : null;
    }
    return file[0] === 0xff && file[1] === 0xd8 ? jpeg.decode(file, { useTArray: true, maxResolutionInMP: MAX_PIXELS / 1e6, maxMemoryUsageInMB: 256 }) : null;
  } catch {
    return null;
  }
}

let line: Promise<unknown> = Promise.resolve();
let waiting = 0;

/** One picture at a time, because reading is heavy. Null when the line is too long or it takes too long. */
async function readText(file: Buffer): Promise<string | null> {
  if (waiting >= MAX_WAITING) return null;
  waiting++;
  const mine = line.then(() => recognize(file)).catch((e) => {
    console.error("The picture reader failed:", e instanceof Error ? e.message : e);
    return null;
  }).finally(() => waiting--);
  line = mine;
  return mine;
}

/** The time limit covers the start too: a reader that cannot start must not hold up the line. */
async function recognize(file: Buffer): Promise<string | null> {
  const starting = createWorker("eng", 1, { langPath: path.join(process.cwd(), "public"), cacheMethod: "none", errorHandler: () => {} });
  const stop = () => void starting.then((w) => w.terminate()).catch(() => {});
  let timer: NodeJS.Timeout | undefined;
  try {
    const tooLong = new Promise<null>((r) => { timer = setTimeout(r, READ_MS, null); });
    return await Promise.race([starting.then((w) => w.recognize(file)).then((r) => r.data.text), tooLong]);
  } finally {
    clearTimeout(timer);
    stop();
  }
}
