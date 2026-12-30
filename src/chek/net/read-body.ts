import { isObject, json } from "../text/value";

/** Everything in a stream, or null when that is more than `max` bytes. They are counted: a stated length can lie. */
export async function readCapped(stream: ReadableStream<Uint8Array> | null, max: number): Promise<Buffer | null> {
  const parts: Uint8Array[] = [];
  let room = max;
  for await (const part of (stream ?? []) as unknown as AsyncIterable<Uint8Array>) {
    if ((room -= part.length) < 0) return null; // leaving the loop cancels the stream
    parts.push(part);
  }
  return Buffer.concat(parts);
}

export async function readJson(req: Request, max: number): Promise<Record<string, unknown> | null> {
  const body = await readCapped(req.body, max).catch(() => null);
  const sent = body && json(body);
  return isObject(sent) ? sent : null;
}
