/**
 * A Dashen Super App receipt QR only supplies the FT Ref. Everywhere it enters
 * (detection, verifier, API) it must behave exactly like the typed FT Ref, the
 * raw token must never be sent to the bank (it answers HTTP 401 for it), and
 * the QR alone must never produce a verified result. Payloads are synthetic
 * (tests/fixtures/dashen-qr.ts).
 */
import { verify } from "@/chek/verify";
import { describe, it, expect, afterEach, vi } from "vitest";

import { DASHEN_NOT_FOUND } from "@/chek/parsers/dashen";

import { SYNTHETIC_QR, SYNTHETIC_REF, dashenQr } from "../fixtures/dashen-qr";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const RECEIPT_URL = `https://receipts.dashenbanksc.com/receipt/${SYNTHETIC_REF}`;

/** A Dashen HTML receipt for `ref` (synthetic). */
function receiptHtml(ref: string = SYNTHETIC_REF, amount = "12,600.00"): string {
  return `<!DOCTYPE html><html><head><script>var x = "<div>";</script></head><body>
    <h1>Dashen Bank Super App Electronic Receipt</h1>
    <div><span>Sender Name:</span><span>Test Sender</span></div>
    <div><span>Sender Account Number:</span><span>2912******911</span></div>
    <div><span>Narrative:</span><span>Course fee</span></div>
    <div><span>Receiver Name:</span><span>Test Receiver</span></div>
    <div><span>Receiver Account Number:</span><span>7938******911</span></div>
    <div><span>Transaction Reference:</span><span>${ref}</span></div>
    <div><span>Transaction Date:</span><span>Jul 9, 2026, 10:25:33 pm</span></div>
    <table><tr><td>Transaction Amount</td><td>ETB ${amount}</td></tr>
    <tr><td>Total</td><td>ETB ${amount}</td></tr></table></body></html>`;
}

const html = (body: string, status = 200) =>
  new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });


/** Every URL that was fetched, as strings. */
const fetched = (fetchMock: { mock: { calls: unknown[][] } }) => fetchMock.mock.calls.map((c) => String(c[0]));

describe("Verifier: qrData", () => {
  const v = { verify };

  it("looks the decoded FT Ref up at Dashen, never the raw token", async () => {
    const fetchMock = vi.fn<(url: string | URL | Request) => Promise<Response>>(async () => html(receiptHtml()));
    vi.stubGlobal("fetch", fetchMock);
    const r = await v.verify({ bank: "dashen", qrData: SYNTHETIC_QR });
    expect(fetched(fetchMock)).toEqual([RECEIPT_URL]);
    // The regression this guards: the raw token answers HTTP 401 and is
    // reported as a retryable outage.
    expect(fetched(fetchMock).join()).not.toContain("superappreceipt_");
    expect(r.ok && r.value.verified).toBe(true);
    if (r.ok) {
      expect(r.value.reference).toBe(SYNTHETIC_REF);
      expect(r.value.sourceUrl).toBe(RECEIPT_URL);
      expect(r.value.bankCode).toBe("dashen");
    }
  });

  it("no bank named: the QR still goes to Dashen", async () => {
    const fetchMock = vi.fn<(url: string | URL | Request) => Promise<Response>>(async () => html(receiptHtml()));
    vi.stubGlobal("fetch", fetchMock);
    const r = await v.verify({ bank: "", qrData: SYNTHETIC_QR });
    expect(fetched(fetchMock)).toEqual([RECEIPT_URL]);
    expect(r.ok && r.value.verified).toBe(true);
  });

  it("the QR alone never verifies: Dashen has no such receipt", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response('{"message":"Transaction not found"}', { status: 400, headers: { "content-type": "application/json" } }))
    );
    const r = await v.verify({ bank: "dashen", qrData: SYNTHETIC_QR });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.kind).toBe("EXTRACTION_ERROR");
      if (r.error.kind === "EXTRACTION_ERROR") expect(r.error.message).toBe(DASHEN_NOT_FOUND);
    }
  });

  it("the QR alone never verifies: a receipt for a different FT Ref fails the gate", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => html(receiptHtml("B22WDTI0000000XX"))));
    const r = await v.verify({ bank: "dashen", qrData: SYNTHETIC_QR });
    expect(r.ok && r.value.verified).toBeFalsy();
  });

  it("the QR alone never verifies: a page with no amount fails the gate", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => html(receiptHtml(SYNTHETIC_REF, ""))));
    const r = await v.verify({ bank: "dashen", qrData: SYNTHETIC_QR });
    expect(r.ok && r.value.verified).toBeFalsy();
  });

  it("with another bank named it is rejected before any fetch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    for (const bank of ["boa", "cbe", "telebirr", "mpesa"]) {
      const r = await v.verify({ bank, qrData: SYNTHETIC_QR });
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.error.kind).toBe("MISSING_INPUT");
        expect("message" in r.error && r.error.message).toMatch(/belongs to Dashen/);
      }
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a malformed Dashen QR is never resolved to a Dashen reference", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const r = await v.verify({ bank: "dashen", qrData: dashenQr(SYNTHETIC_REF).replace("e49f6442", "00000000") });
    expect(r.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a Dashen QR is not read as a Telebirr or BOA QR on the way in", async () => {
    const fetchMock = vi.fn<(url: string | URL | Request) => Promise<Response>>(async () => html(receiptHtml()));
    vi.stubGlobal("fetch", fetchMock);
    // No bank named at all: Telebirr and BOA would both claim it first if the
    // Dashen prefix check were in the wrong place.
    const r = await v.verify({ bank: "", qrData: SYNTHETIC_QR });
    expect(fetched(fetchMock)).toEqual([RECEIPT_URL]);
    expect(r.ok && r.value.bankCode).toBe("dashen");
  });
});
