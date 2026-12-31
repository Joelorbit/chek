/**
 * Hijra and Rammis still serve certificates that expired in November 2026. Until PIN_END Check accepts
 * these two by their exact public key: only the bank's own server holds the private key that fits it.
 */
import { createHash } from "node:crypto";
import type { TLSSocket } from "node:tls";
import { Agent, buildConnector } from "undici";

export const PIN_END = Date.parse("2027-03-01T00:00:00Z");

/** SHA-256 of each bank's public key. */
const PINS = new Map([
  ["receipt.hijradigital.com", "QfpQWH8P6NOMzM+W04tEd5o91B2kRYUJfK5yiOw0Cp0="],
  ["invoice.rammisbank.et", "ETJlau+3ETx9qoO/153z+aaHzHQdsi/8irYFrntd6v0="],
]);

type Line = Pick<TLSSocket, "authorized" | "authorizationError" | "getPeerX509Certificate">;

export function trusted(host: string, line: Line, now = Date.now()): boolean {
  if (line.authorized) return true;
  const onlyExpired = String(line.authorizationError) === "CERT_HAS_EXPIRED";
  const pin = onlyExpired && now < PIN_END ? PINS.get(host) : undefined;
  const key = pin && line.getPeerX509Certificate()?.publicKey;
  return !!key && createHash("sha256").update(key.export({ format: "der", type: "spki" })).digest("base64") === pin;
}

// Every connection made here goes through trusted() before a byte is sent.
const open = buildConnector({ maxCachedSessions: 0, rejectUnauthorized: false });
const dispatcher = new Agent({
  connect: (to, done) =>
    open({ ...to, servername: to.hostname }, (error, socket) => {
      const line = socket as TLSSocket | null;
      if (error || !line) return done(error ?? new Error("No connection"), null);
      if (trusted(to.hostname, line)) return done(null, line);
      line.destroy();
      done(Object.assign(new Error("Certificate refused"), { code: String(line.authorizationError) }), null);
    }),
});

/** Fetch options for the two pinned hosts. Every other host gets Node's normal check. */
export const pinned = (url: URL): object => (PINS.has(url.host) && Date.now() < PIN_END ? { dispatcher } : {});
