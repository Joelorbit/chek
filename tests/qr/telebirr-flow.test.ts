/**
 * A Telebirr receipt QR only supplies the transaction number. Everywhere it
 * enters (detection, verifier, API, batch) it must behave exactly like the
 * typed number, and the QR alone must never produce a verified result.
 * Payloads are synthetic (tests/fixtures/telebirr-qr.ts).
 */
import { verify } from "@/chek/verify";
import { describe, it, expect, afterEach, vi } from "vitest";


import { SYNTHETIC_QR, SYNTHETIC_REF, telebirrQr } from "../fixtures/telebirr-qr";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const RECEIPT_URL = (ref: string) => `https://transactioninfo.ethiotelecom.et/receipt/${ref}`;

/** A Telebirr receipt page for `ref` (synthetic). */
const receiptHtml = (ref: string, status = "Completed") =>
  `<html><title>telebirr receipt</title><table>` +
  `<tr><td>Payer Name</td><td>Test Payer</td></tr>` +
  `<tr><td>Credited Party name</td><td>Test Shop</td></tr>` +
  `<tr><td>transaction status</td><td>${status}</td></tr>` +
  `<tr><td>Invoice No.</td><td>${ref}</td></tr>` +
  `<tr><td>Settled Amount</td><td>101.00 Birr</td></tr>` +
  `</table></html>`;


describe("Verifier: qrData", () => {
  const v = { verify };

  it("looks the transaction number up at Telebirr, like a typed reference", async () => {
    const fetchMock = vi.fn(async () => new Response(receiptHtml(SYNTHETIC_REF), { status: 200, headers: { "content-type": "text/html" } }));
    vi.stubGlobal("fetch", fetchMock);
    const r = await v.verify({ bank: "telebirr", qrData: SYNTHETIC_QR });
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toBe(RECEIPT_URL(SYNTHETIC_REF));
    // Verified because Telebirr's own page confirmed it, through the normal gate.
    expect(r.ok && r.value.verified).toBe(true);
    if (r.ok) {
      expect(r.value.reference).toBe(SYNTHETIC_REF);
      expect(r.value.sourceUrl).toBe(RECEIPT_URL(SYNTHETIC_REF));
      expect(r.value.decodedOnly).toBeUndefined();
    }
  });

  it("no bank named: the QR still goes to Telebirr", async () => {
    const fetchMock = vi.fn(async () => { throw new Error("ETIMEDOUT"); });
    vi.stubGlobal("fetch", fetchMock);
    await v.verify({ bank: "", qrData: SYNTHETIC_QR });
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toBe(RECEIPT_URL(SYNTHETIC_REF));
  });

  it("the QR alone never verifies: Telebirr unreachable (geo-block) is a failure, not decodedOnly", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("ETIMEDOUT"); }));
    const r = await v.verify({ bank: "telebirr", qrData: SYNTHETIC_QR });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.kind).toBe("ENDPOINT_ERROR");
  });

  it("the QR alone never verifies: Telebirr has no such receipt", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html><body>This request is not correct</body></html>", { status: 200, headers: { "content-type": "text/html" } })));
    const r = await v.verify({ bank: "telebirr", qrData: SYNTHETIC_QR });
    expect(r.ok && r.value.verified).toBeFalsy();
  });

  it("a receipt for a different transaction number does not pass the gate", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(receiptHtml("ZZZ9Y8X7W6"), { status: 200, headers: { "content-type": "text/html" } })));
    const r = await v.verify({ bank: "telebirr", qrData: SYNTHETIC_QR });
    expect(r.ok && r.value.verified).toBeFalsy();
  });

  it("a failed transaction does not pass the gate", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(receiptHtml(SYNTHETIC_REF, "Failed"), { status: 200, headers: { "content-type": "text/html" } })));
    const r = await v.verify({ bank: "telebirr", qrData: SYNTHETIC_QR });
    expect(r.ok && r.value.verified).toBeFalsy();
  });

  it("with another bank named it is rejected before any fetch (never sent to BOA's decryptor)", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    for (const bank of ["boa", "cbe", "mpesa"]) {
      const r = await v.verify({ bank, qrData: SYNTHETIC_QR });
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.error.kind).toBe("MISSING_INPUT");
        expect("message" in r.error && r.error.message).toMatch(/belongs to Telebirr/);
      }
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a malformed Telebirr QR is not resolved to a Telebirr reference", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const r = await v.verify({ bank: "telebirr", qrData: telebirrQr(SYNTHETIC_REF, { crc: "0000" }) });
    expect(r.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
