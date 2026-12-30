/** Finds the receipt in a screenshot: its QR code first, then its printed text. A misread letter only ends in "not found". */
import path from "node:path";
import jpeg from "jpeg-js";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { createWorker } from "tesseract.js";
import type { Seen } from "..";
import { refuse, type Refusal } from "../types";
import { linksIn, referenceIn } from "./text";

const MAX_PIXELS = 16_000_000;
const READ_MS = 20_000;
const MAX_WAITING = 3;

const no = (error: string) => refuse("input", error, { field: "receipt" });

export async function readPhoto(base64: string): Promise<Seen | Refusal> {
  const file = Buffer.from(base64.replace(/^data:image\/\w+;base64,/, ""), "base64");
  const picture = unpack(file);
  if (!picture) return no("This is not a JPEG or PNG picture, or it is too large.");
  const qr = jsQR(new Uint8ClampedArray(picture.data.buffer, picture.data.byteOffset, picture.data.length), picture.width, picture.height);
  if (qr?.data) return { receipt: qr.data, from: "qr" };

  if (waiting >= MAX_WAITING) return refuse("busy", "chek is reading many pictures right now. Try again in a minute, or send the receipt link.", { wait: 60 });
  const text = await inLine(() => recognize(file));
  const receipt = linksIn(text)[0] ?? referenceIn(text);
  return receipt ? { receipt, from: "text" } : no("No receipt was found in this picture. Send the receipt link or its reference.");
}

/** The size is checked before anything is unpacked, so a small file cannot fill the memory. */
function unpack(file: Buffer): { data: Uint8Array; width: number; height: number } | null {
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

/** One picture at a time, because reading is heavy. A reader that fails has read nothing. */
function inLine(work: () => Promise<string>): Promise<string> {
  waiting++;
  const mine = line.then(work).catch((error) => {
    console.error("The picture reader failed:", error instanceof Error ? error.message : error);
    return "";
  }).finally(() => waiting--);
  line = mine;
  return mine;
}

/** The time limit covers the start too: a reader that cannot start must not hold up the line. */
async function recognize(file: Buffer): Promise<string> {
  const starting = createWorker("eng", 1, { langPath: path.join(process.cwd(), "node_modules/@tesseract.js-data/eng/4.0.0_best_int"), cacheMethod: "none", errorHandler: () => {} });
  let timer: NodeJS.Timeout | undefined;
  try {
    const tooLong = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("too slow")), READ_MS); });
    return await Promise.race([starting.then((worker) => worker.recognize(file)).then((page) => page.data.text), tooLong]);
  } finally {
    clearTimeout(timer);
    void starting.then((worker) => worker.terminate()).catch(() => {});
  }
}
