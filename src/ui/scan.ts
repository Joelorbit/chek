/** Reads a receipt out of a picture, on the device. Nothing is uploaded. */
import { settle } from "@/check/input/letters";
import { PARTS, receiptIn, type Signs } from "@/check/input/text";

const LONGEST = 2400;

/** One part of a picture, drawn about as large as the whole picture: a small QR is hard to read at first. */
function draw(picture: ImageBitmap | HTMLVideoElement, [left, top, wide, high] = PARTS[0]) {
  const [width, height] = picture instanceof HTMLVideoElement ? [picture.videoWidth, picture.videoHeight] : [picture.width, picture.height];
  const part = [width * left, height * top, width * wide, height * high] as const;
  const zoom = Math.min(1 / high, LONGEST / Math.max(part[2], part[3]));

  const sheet = document.createElement("canvas");
  [sheet.width, sheet.height] = [Math.ceil(part[2] * zoom), Math.ceil(part[3] * zoom)];
  const pen = sheet.getContext("2d", { willReadFrequently: true })!;
  pen.drawImage(picture, ...part, 0, 0, sheet.width, sheet.height);
  return { sheet, pixels: pen.getImageData(0, 0, sheet.width, sheet.height) };
}

type Detector = new (options: { formats: string[] }) => { detect(picture: ImageBitmapSource): Promise<{ rawValue: string }[]> };

/** Android phones have a QR reader of their own, quicker and with better eyes than ours. */
async function builtIn(picture: ImageBitmap | HTMLVideoElement): Promise<string | undefined> {
  const { BarcodeDetector } = globalThis as { BarcodeDetector?: Detector };
  try {
    return BarcodeDetector && (await new BarcodeDetector({ formats: ["qr_code"] }).detect(picture))[0]?.rawValue;
  } catch {
    return undefined; // some browsers have only the name
  }
}

async function look(picture: ImageBitmap | HTMLVideoElement, parts: number[][]): Promise<string | undefined> {
  const seen = await builtIn(picture);
  if (seen) return seen;
  const { default: findQr } = await import("jsqr");
  for (const part of parts) {
    const { data, width, height } = draw(picture, part).pixels;
    const found = findQr(data, width, height, { inversionAttempts: "attemptBoth" })?.data;
    if (found) return found;
  }
}

export const qrInFrame = (video: HTMLVideoElement) => look(video, PARTS.slice(0, 1));

export async function qrInImage(file: Blob): Promise<string | undefined> {
  const picture = await createImageBitmap(file);
  return look(picture, PARTS).finally(() => picture.close());
}

/** The link or reference printed on a picture without a QR. */
export async function receiptInImage(file: Blob, banks: Signs[]): Promise<string | undefined> {
  const { createWorker } = await import("tesseract.js");
  const picture = await createImageBitmap(file);
  const { sheet, pixels } = draw(picture);
  picture.close();
  const reader = await createWorker("eng", 1, { workerPath: "/ocr/worker.min.js", corePath: "/ocr", langPath: "/ocr", workerBlobURL: false, errorHandler: () => {} });
  const { data } = await reader.recognize(sheet, {}, { blocks: true }).finally(() => reader.terminate());
  return receiptIn(settle(pixels, data.blocks), banks);
}
