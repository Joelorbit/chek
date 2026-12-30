/** Reads a receipt out of a picture, on the device. Nothing is uploaded. */

type Source = ImageBitmap | HTMLVideoElement;
type Region = { x: number; y: number; w: number; h: number; scale: number };

const MAX_EDGE = 2000;

function draw(src: Source, r: Region): ImageData {
  const scale = Math.min(r.scale, MAX_EDGE / Math.max(r.w, r.h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(r.w * scale));
  canvas.height = Math.max(1, Math.round(r.h * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

async function qrIn(data: ImageData): Promise<string | null> {
  const jsQR = (await import("jsqr")).default;
  return jsQR(data.data, data.width, data.height, { inversionAttempts: "attemptBoth" })?.data || null;
}

/** One camera frame. */
export const qrInFrame = (video: HTMLVideoElement): Promise<string | null> =>
  qrIn(draw(video, { x: 0, y: 0, w: video.videoWidth, h: video.videoHeight, scale: 1 }));

/** The QR in a screenshot: the whole picture, then the bottom half and the middle enlarged. */
export async function qrInImage(file: Blob): Promise<string | null> {
  const img = await createImageBitmap(file);
  const { width: w, height: h } = img;
  const regions: Region[] = [
    { x: 0, y: 0, w, h, scale: 1 },
    { x: 0, y: h / 2, w, h: h / 2, scale: 2 },
    { x: w * 0.3, y: h * 0.3, w: w * 0.4, h: h * 0.4, scale: 3 },
  ];
  try {
    for (const r of regions) {
      const found = await qrIn(draw(img, r));
      if (found) return found;
    }
    return null;
  } finally {
    img.close();
  }
}

/**
 * The receipt link or reference printed on a screenshot without a QR. A
 * printed O and 0 look alike, so the person checks this before it is sent.
 */
export async function referenceInImage(file: Blob, patterns: RegExp[]): Promise<string | null> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, {
    workerPath: "/ocr/worker.min.js", corePath: "/ocr", langPath: "/", workerBlobURL: false,
    errorHandler: () => {},
  });
  try {
    return referenceInText((await worker.recognize(file)).data.text, patterns);
  } finally {
    await worker.terminate();
  }
}

const LABEL = /(?:reference|ref(?:erence)?\s*(?:no|number)|transaction\s*(?:id|no|number|ref)|invoice\s*(?:no|number)|receipt\s*(?:no|number|id))[^A-Za-z0-9\n]*\n?\s*([A-Z0-9-]{8,30})\b/gi;

export function referenceInText(text: string, patterns: RegExp[]): string | null {
  const link = text.match(/https:\/\/[^\s"'<>]+\.et\S*|https:\/\/(?:receipts?\.\S+|cs\.bankofabyssinia\.com\S*)/i)?.[0];
  if (link) return link;
  const real = (t: string) => /\d/.test(t) && /[A-Z]/i.test(t);
  const labelled = [...text.matchAll(LABEL)].map((m) => m[1]).find(real);
  if (labelled) return labelled;
  const words = text.match(/\b[A-Z0-9]{10,24}\b/g) ?? [];
  return words.find((w) => real(w) && patterns.some((p) => p.test(w))) ?? null;
}
