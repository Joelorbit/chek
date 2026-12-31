/** Reads a receipt out of a picture, on the device. Nothing is uploaded. */
import { linksIn, referenceIn } from "@/check/input/text";

/** Shares of a picture: left, top, width, height. */
const WHOLE = [0, 0, 1, 1];
/** Banks print the QR in the lower half or in the middle, sometimes too small to read at first. */
const PARTS = [WHOLE, [0, 0.5, 1, 0.5], [0.3, 0.3, 0.4, 0.4]];
const LONGEST = 2000;

/** Looks at one part, drawn about as large as the whole picture. */
async function look(picture: ImageBitmap | HTMLVideoElement, [left, top, wide, high]: number[]): Promise<string | undefined> {
  const [width, height] = picture instanceof HTMLVideoElement ? [picture.videoWidth, picture.videoHeight] : [picture.width, picture.height];
  const part = [width * left, height * top, width * wide, height * high] as const;
  const zoom = Math.min(1 / high, LONGEST / Math.max(part[2], part[3]));

  const sheet = document.createElement("canvas");
  [sheet.width, sheet.height] = [Math.ceil(part[2] * zoom), Math.ceil(part[3] * zoom)];
  const pen = sheet.getContext("2d", { willReadFrequently: true })!;
  pen.drawImage(picture, ...part, 0, 0, sheet.width, sheet.height);

  const { default: findQr } = await import("jsqr");
  return findQr(pen.getImageData(0, 0, sheet.width, sheet.height).data, sheet.width, sheet.height, { inversionAttempts: "attemptBoth" })?.data;
}

export const qrInFrame = (video: HTMLVideoElement) => look(video, WHOLE);

export async function qrInImage(file: Blob): Promise<string | undefined> {
  const picture = await createImageBitmap(file);
  let found: string | undefined;
  for (const part of PARTS) found ||= await look(picture, part);
  picture.close();
  return found;
}

/** The link or reference printed on a picture without a QR. O and 0 look alike, so the person checks it before it is sent. */
export async function referenceInImage(file: Blob): Promise<string | undefined> {
  const { createWorker } = await import("tesseract.js");
  const reader = await createWorker("eng", 1, { workerPath: "/ocr/worker.min.js", corePath: "/ocr", langPath: "/ocr", workerBlobURL: false, errorHandler: () => {} });
  const { data } = await reader.recognize(file).finally(() => reader.terminate());
  return linksIn(data.text)[0] ?? referenceIn(data.text);
}
