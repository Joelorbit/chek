/** Finds the receipt in a screenshot: its QR code first, then its printed text. */
import path from "node:path";
import jpeg from "jpeg-js";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { createWorker } from "tesseract.js";
import type { Seen } from "..";
import { banks } from "../banks";
import { refuse, type Refusal } from "../types";
import { settle, type Picture } from "./letters";
import { PARTS, receiptIn } from "./text";

const MAX_PIXELS = 16_000_000;
const READ_MS = 20_000;
const MAX_WAITING = 3;

const no = (error: string) => refuse("input", error, { field: "receipt" });

export async function readPhoto(base64: string): Promise<Seen | Refusal> {
  const file = Buffer.from(base64.replace(/^data:image\/\w+;base64,/, ""), "base64");
  const picture = unpack(file);
  if (!picture) return no("This is not a JPEG or PNG picture, or it is too large.");
  for (const part of PARTS) {
    const { data, width, height } = cut(picture, part);
    const qr = jsQR(data, width, height);
    if (qr?.data) return { receipt: qr.data, from: "qr" };
  }

  if (waiting >= MAX_WAITING) return refuse("busy", "Many pictures are being read right now. Try again in a minute, or send the receipt link.", { wait: 60 });
  const receipt = receiptIn(await inLine(() => recognize(file, picture)), banks);
  return receipt ? { receipt, from: "text" } : no("No receipt was found in this picture. Send the receipt link or its reference.");
}

/** The size is checked before anything is unpacked, so a small file cannot fill the memory. */
function unpack(file: Buffer): Picture | null {
  try {
    if (file.length > 33 && file.readUInt32BE(0) === 0x89504e47) {
      return file.readUInt32BE(16) * file.readUInt32BE(20) <= MAX_PIXELS ? PNG.sync.read(file) : null;
    }
    return file[0] === 0xff && file[1] === 0xd8 ? jpeg.decode(file, { useTArray: true, maxResolutionInMP: MAX_PIXELS / 1e6, maxMemoryUsageInMB: 256 }) : null;
  } catch {
    return null;
  }
}

function cut({ data, width, height }: Picture, [left, top, wide, high]: number[]) {
  const [x, y, w, h] = [width * left, height * top, width * wide, height * high].map(Math.floor);
  const part = new Uint8ClampedArray(w * h * 4);
  for (let row = 0; row < h; row++) part.set(data.subarray(((y + row) * width + x) * 4, ((y + row) * width + x + w) * 4), row * w * 4);
  return { data: part, width: w, height: h };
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
async function recognize(file: Buffer, picture: Picture): Promise<string> {
  const starting = createWorker("eng", 1, { langPath: path.join(process.cwd(), "node_modules/@tesseract.js-data/eng/4.0.0_best_int"), cacheMethod: "none", errorHandler: () => {} });
  let timer: NodeJS.Timeout | undefined;
  try {
    const tooLong = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("too slow")), READ_MS); });
    return await Promise.race([starting.then((worker) => worker.recognize(file, {}, { blocks: true })).then((page) => settle(picture, page.data.blocks)), tooLong]);
  } finally {
    clearTimeout(timer);
    void starting.then((worker) => worker.terminate()).catch(() => {});
  }
}
