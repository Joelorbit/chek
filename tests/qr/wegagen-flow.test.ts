/**
 * A Wegagen receipt QR only supplies the share id inside its prose. Everywhere
 * it enters (detection, verifier, API) it must behave exactly like the pasted
 * share link, the names and accounts in the same text must never be used, and
 * the QR alone must never produce a verified result. Payloads are synthetic
 * (tests/fixtures/wegagen/records.ts).
 */
import { verify } from "@/chek/verify";
import { describe, it, expect, afterEach, vi } from "vitest";

import { WEGAGEN_SHARE_URL, WEGAGEN_NOT_FOUND } from "@/chek/parsers/wegagen";
import { parseWegagenQr, isWegagenQrPayload, WEGAGEN_QR_MAX_INPUT } from "@/chek/input/qr/wegagen";

import { SYNTH_WEGAGEN_ID, SYNTH_WEGAGEN_LINK, SYNTH_WEGAGEN_QR, synthRef, wegagenRecord } from "../fixtures/wegagen/records";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const API = `https://transinfo.wegagenbanksc.com.et:8011/sms_wega/txn/`;

const json = (body: unknown) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });


/** Every URL that was fetched, as strings. */
const fetched = (fetchMock: { mock: { calls: unknown[][] } }) => fetchMock.mock.calls.map((c) => String(c[0]));

describe("parseWegagenQr", () => {
  it("reads exactly one share id out of the prose", () => {
    expect(parseWegagenQr(SYNTH_WEGAGEN_QR)).toEqual({ ok: true, shareId: SYNTH_WEGAGEN_ID });
    expect(isWegagenQrPayload(SYNTH_WEGAGEN_QR)).toBe(true);
    // Whitespace and a greeting around it change nothing.
    expect(parseWegagenQr(`  \n${SYNTH_WEGAGEN_QR}\n `).ok).toBe(true);
  });

  it("uppercases the id: only capitals answer with the full record", () => {
    expect(parseWegagenQr(SYNTH_WEGAGEN_QR.toLowerCase())).toEqual({ ok: true, shareId: SYNTH_WEGAGEN_ID });
  });

  it("accepts the link on any port, with or without one", () => {
    for (const link of [`${WEGAGEN_SHARE_URL}${SYNTH_WEGAGEN_ID}`, `https://transinfo.wegagenbanksc.com.et:8183/?id=${SYNTH_WEGAGEN_ID}`]) {
      expect(parseWegagenQr(`Click here: ${link} - Wegagen Bank.`), link).toEqual({ ok: true, shareId: SYNTH_WEGAGEN_ID });
    }
  });

  it("rejects anything that is not one well-formed share link", () => {
    for (const bad of ["", "   ", "no link here", `https://transinfo.wegagenbanksc.com.et:8183/?id=`, `?id=${SYNTH_WEGAGEN_ID}`]) {
      expect(parseWegagenQr(bad).ok, JSON.stringify(bad)).toBe(false);
    }
    // Wrong host, wrong id length, wrong charset.
    expect(parseWegagenQr(`https://evil.example/?id=${SYNTH_WEGAGEN_ID}`).ok).toBe(false);
    expect(parseWegagenQr(`https://transinfo.wegagenbanksc.com.et.evil/?id=${SYNTH_WEGAGEN_ID}`).ok).toBe(false);
    // A share link nested in another URL's query is not a Wegagen receipt.
    expect(parseWegagenQr(`https://evil.example/?next=${SYNTH_WEGAGEN_LINK}`).ok).toBe(false);
    expect(parseWegagenQr(`${WEGAGEN_SHARE_URL}${SYNTH_WEGAGEN_ID.slice(0, 23)}`).ok).toBe(false);
    expect(parseWegagenQr(`${WEGAGEN_SHARE_URL}${SYNTH_WEGAGEN_ID}1`).ok).toBe(false);
    expect(parseWegagenQr(`${WEGAGEN_SHARE_URL}000SAMP26000000000000__/`).ok).toBe(false);
  });

  it("never throws on non-text input, and caps the size before any regex", () => {
    for (const bad of [null, undefined, 42, {}, Buffer.alloc(8)]) {
      expect(parseWegagenQr(bad), String(bad)).toEqual({ ok: false, reason: "notText" });
    }
    expect(parseWegagenQr(`x${"a".repeat(WEGAGEN_QR_MAX_INPUT)}`)).toEqual({ ok: false, reason: "tooLong" });
    expect(parseWegagenQr(`x${"a".repeat(WEGAGEN_QR_MAX_INPUT * 4 + 1)}`)).toEqual({ ok: false, reason: "tooLong" });
    // The real QR text is about 400 characters: far below the cap.
    expect(SYNTH_WEGAGEN_QR.length).toBeLessThan(WEGAGEN_QR_MAX_INPUT);
  });
});

describe("Verifier: qrData", () => {
  const v = { verify };

  it("looks the decoded share id up at Wegagen's own endpoint", async () => {
    const fetchMock = vi.fn(async () => json(wegagenRecord("SAMPLE1")));
    vi.stubGlobal("fetch", fetchMock);
    const r = await v.verify({ bank: "wegagen", qrData: SYNTH_WEGAGEN_QR });
    expect(fetched(fetchMock)).toEqual([`${API}${SYNTH_WEGAGEN_ID}`]);
    expect(r.ok && r.value.verified).toBe(true);
    if (!r.ok) return;
    expect(r.value.reference).toBe(synthRef("SAMPLE1"));
    expect(r.value.sourceUrl).toBe(SYNTH_WEGAGEN_LINK);
    expect(r.value.bankCode).toBe("wegagen");
    expect(r.value.senderAccount).toBe("1*****0000001");
  });

  it("no bank named: the QR still goes to Wegagen, and nowhere else", async () => {
    const fetchMock = vi.fn(async () => json(wegagenRecord("SAMPLE1")));
    vi.stubGlobal("fetch", fetchMock);
    const r = await v.verify({ bank: "", qrData: SYNTH_WEGAGEN_QR });
    expect(fetched(fetchMock)).toEqual([`${API}${SYNTH_WEGAGEN_ID}`]);
    expect(r.ok && r.value.verified).toBe(true);
  });

  it("the QR alone never verifies: Wegagen has no such transaction", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(WEGAGEN_NOT_FOUND)));
    const r = await v.verify({ bank: "", qrData: SYNTH_WEGAGEN_QR });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.kind).toBe("EXTRACTION_ERROR");
      if (r.error.kind === "EXTRACTION_ERROR") expect(r.error.message).toMatch(/no transaction with this share id/);
    }
  });

  it("with another bank named it is rejected before any fetch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    for (const bank of ["boa", "cbe", "telebirr", "zamzam"]) {
      const r = await v.verify({ bank, qrData: SYNTH_WEGAGEN_QR });
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.error.kind).toBe("MISSING_INPUT");
        if (r.error.kind === "MISSING_INPUT") expect(r.error.message).toMatch(/belongs to Wegagen/);
      }
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("text that is not a Wegagen QR is never resolved to a Wegagen share id", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const r = await v.verify({ bank: "wegagen", qrData: "Amount ETB-1,250.00 transferred, no link" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.kind).toBe("REF_ERROR");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
