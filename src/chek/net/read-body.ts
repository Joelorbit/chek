/**
 * A JSON object from a request, or null. The stream itself is counted, so a
 * body that lies about its length still stops at `maxBytes`.
 */
export async function readJson(req: Request, maxBytes: number): Promise<Record<string, unknown> | null> {
  if (!req.body) return null;
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for await (const chunk of req.body as unknown as AsyncIterable<Uint8Array>) {
      total += chunk.byteLength;
      if (total > maxBytes) return null; // leaving the loop cancels the stream
      chunks.push(chunk);
    }
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
