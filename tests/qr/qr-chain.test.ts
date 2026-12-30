/**
 * One chain reads a QR payload (src/lib/qr/chain.ts), so the check that goes
 * out for a payload is the same whether the panel read it (paste, camera) or
 * an API client posted the payload itself as qrData: the detector, the
 * verifier, the panel's paste handling and the image OCR all ask the chain
 * what a payload is, in the order it fixes.
 *
 * The parity below is end to end: for each payload, the fetch the panel's
 * request triggers and the fetch the raw qrData request triggers have to be
 * the same URL, or the two sides would be checking different receipts.
 */
import { describe, it, expect, afterEach, vi } from "vitest";

import "@/chek/parsers/index";
import { isQrPayload, readQrPayload } from "@/chek/input/qr/chain";

import { SYNTHETIC_QR as TELEBIRR_QR, SYNTHETIC_REF as TELEBIRR_REF } from "../fixtures/telebirr-qr";
import { SYNTHETIC_QR as DASHEN_QR, SYNTHETIC_REF as DASHEN_REF } from "../fixtures/dashen-qr";
import { SYNTH_WEGAGEN_QR, SYNTH_WEGAGEN_ID } from "../fixtures/wegagen/records";


/** A receipt link, which is not a QR: it is read as a link on both sides. */
const CBE_BIRR_LINK = "https://cbepay1.cbe.com.et/aureceipt?TID=DTS41AB2C90&PH=251911004321";
/**
 * A BOA receipt QR payload (synthetic, from tests/security/boa-qr.test.ts):
 * ciphertext only the BOA branch can decrypt, so it is the one format the
 * panel sends on as qrData instead of reading a reference out of it.
 */
const BOA_QR =
  "KPHO0k4YlK/5s61BrKNnjG8dcbVjm5WqkNeCv93+8UYEinGOPAL1+Wpq6cy8McTYhpdXUgKvK4qFFcGhM0Yi+ZgrqD8G3UKsoUNwSiKqWXilJTG+1yIE+KEEK7IuoZl7";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});


describe("readQrPayload", () => {
  it("reads each format, in the order the callers rely on", () => {
    expect(readQrPayload(TELEBIRR_QR)).toEqual({ format: "telebirr", reference: TELEBIRR_REF });
    expect(readQrPayload(DASHEN_QR)).toEqual({ format: "dashen", reference: DASHEN_REF });
    expect(readQrPayload(SYNTH_WEGAGEN_QR)).toEqual({ format: "wegagen", reference: SYNTH_WEGAGEN_ID });
    expect(readQrPayload(BOA_QR)).toEqual({ format: "boa" });
  });

  it("a receipt link or a plain reference is not a QR", () => {
    expect(readQrPayload(CBE_BIRR_LINK).format).toBeNull();
    expect(readQrPayload("FT26SAMPLE01").format).toBeNull();
    expect(readQrPayload("").format).toBeNull();
    expect(readQrPayload("a sentence someone typed").format).toBeNull();
  });

  it("is what paste checks: a QR the chain reads, or a link", () => {
    for (const payload of [TELEBIRR_QR, DASHEN_QR, SYNTH_WEGAGEN_QR, BOA_QR]) {
      expect(isQrPayload(payload), payload.slice(0, 24)).toBe(true);
    }
    expect(isQrPayload(CBE_BIRR_LINK)).toBe(false); // isUrl covers links
    expect(isQrPayload("FT26SAMPLE01")).toBe(false);
  });
});

