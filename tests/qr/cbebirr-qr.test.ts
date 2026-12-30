/**
 * CBE Birr receipt QR. On the real receipts (3 checked on 2026-10-16) the QR
 * at the bottom right is the receipt's own link:
 *   https://cbepay1.cbe.com.et/aureceipt?TID={receipt number}&PH={251XXXXXXXXX}
 * so a scan supplies both the receipt number and the payer phone. Like any QR
 * it is only an input: CBE Birr's receipt decides the verdict.
 *
 * Everything here is synthetic. tests/fixtures/cbebirr/synthetic-qr.png
 * encodes SYNTHETIC_LINK below as a version 4 QR, the version the real
 * receipts use (made with segno: version=4, error="l", scale=6, border=4).
 */
import { verify } from "@/chek/verify";
import { describe, it, expect, afterEach, vi } from "vitest";


import { buildSyntheticCbeBirrPdf } from "../fixtures/cbebirr/synthetic-receipt";
import "@/chek/parsers/index";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SYNTHETIC_LINK = "https://cbepay1.cbe.com.et/aureceipt?TID=DTS41AB2C90&PH=251911004321";

const pdf = () =>
  vi.fn(async () => new Response(new Uint8Array(buildSyntheticCbeBirrPdf()), { status: 200, headers: { "content-type": "application/pdf" } }));


describe("qrData in the verifier and /api/verify", () => {
  it("with no bank and no phone, reads both from the QR and verifies against the receipt", async () => {
    const fetchMock = pdf();
    vi.stubGlobal("fetch", fetchMock);
    const r = await verify({ bank: "", qrData: SYNTHETIC_LINK });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({ verified: true, bankCode: "cbebirr", reference: "DTS41AB2C90", amount: 1250.5, senderAccount: "09****4321" });
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toBe(SYNTHETIC_LINK);
  });

  it("the pair in the QR wins over a typed phone", async () => {
    const fetchMock = pdf();
    vi.stubGlobal("fetch", fetchMock);
    await verify({ bank: "cbebirr", qrData: SYNTHETIC_LINK, phoneNumber: "0922000000" });
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toBe(SYNTHETIC_LINK);
  });

  it("a CBE Birr QR sent with another bank is reported, never re-routed or fetched", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const r = await verify({ bank: "cbe", qrData: SYNTHETIC_LINK });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.kind).toBe("MISSING_INPUT");
      expect(r.error.kind === "MISSING_INPUT" && r.error.message).toMatch(/belongs to CBE Birr/);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a look-alike host or a bad receipt number or phone never reaches the network", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const v = { verify };
    for (const qrData of [
      "https://cbepay1.cbe.com.et.evil.example/aureceipt?TID=DTS41AB2C90&PH=251911004321",
      "https://cbepay1.cbe.com.et/aureceipt?TID=DTS41-AB2C90&PH=251911004321",
      "https://cbepay1.cbe.com.et/aureceipt?TID=DTS41AB2C90&PH=251811004321",
    ]) {
      expect((await v.verify({ bank: "", qrData })).ok, qrData).toBe(false);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("only the receipt number and phone are taken from the QR: the fetch always goes to chek's own https URL", async () => {
    const fetchMock = pdf();
    vi.stubGlobal("fetch", fetchMock);
    await verify({ bank: "", qrData: "http://cbepay2.cbe.com.et/aureceipt?TID=DTS41AB2C90&PH=0911004321&x=1" });
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toBe(SYNTHETIC_LINK);
  });

  it("the QR alone is not proof: a receipt for another number or a failed transfer is not verified", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array(buildSyntheticCbeBirrPdf({ status: "Failed" })), { status: 200, headers: { "content-type": "application/pdf" } })));
    expect((await verify({ bank: "", qrData: SYNTHETIC_LINK })).ok).toBe(false);
  });
});
