/**
 * Reads the receipt out of a JPEG, which is what Telegram makes of every photo.
 * Needs: npm install jsqr jpeg-js tesseract.js
 *
 * What it finds is only a question for the bank. A wrong letter ends in "not found".
 */
import jpeg from "jpeg-js";
import jsQR from "jsqr";
import { createWorker } from "tesseract.js";
import { referenceInText } from "./text.ts";

const MAX_BYTES = 10 * 1024 * 1024;

export async function receiptInPhoto(photo: Buffer, { langPath }: { langPath?: string } = {}): Promise<{ receipt: string; from: "qr" | "text" } | null> {
  if (photo.length > MAX_BYTES) return null;
  const qr = qrInJpeg(photo);
  if (qr) return { receipt: qr, from: "qr" };

  // Only one at a time: reading text is heavy work.
  const text = (reading = reading.catch(() => "").then(() => readText(photo, langPath)));
  const receipt = referenceInText(await text);
  return receipt ? { receipt, from: "text" } : null;
}

let reading: Promise<string> = Promise.resolve("");

function qrInJpeg(photo: Buffer): string | null {
  try {
    const { data, width, height } = jpeg.decode(photo, { useTArray: true, maxResolutionInMP: 12, maxMemoryUsageInMB: 256 });
    return jsQR(new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), width, height)?.data || null;
  } catch {
    return null;
  }
}

async function readText(photo: Buffer, langPath?: string): Promise<string> {
  const worker = await createWorker("eng", 1, { cacheMethod: "none", ...(langPath ? { langPath } : {}), errorHandler: () => {} });
  try {
    return (await worker.recognize(photo)).data.text;
  } finally {
    await worker.terminate();
  }
}
