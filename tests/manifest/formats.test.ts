/**
 * Receipt formats: current first, legacy still working, deprecated never fetched.
 *
 * Covers the format data in banks.json and every consumer that reads it:
 * format selection (by input shape, no extra bank request), the verification
 * gate (CBE's Receipt ID is an opaque token), the host allowlist derived from
 * the formats, the legacy CBE PDF path, and GET /api/receipt.
 */
import { verify } from "@/chek/verify";
import { describe, it, expect, afterEach, vi } from "vitest";

import { getAllBanks } from "@/chek/banks";
import { supportedFormats, templateHost } from "@/chek/formats";
import { verificationGate } from "@/chek/gate";
import { allowedHosts, isAllowedUrl } from "@/chek/net/hosts";
import { CBEParser } from "@/chek/parsers/cbe";
import { WegagenParser } from "@/chek/parsers/wegagen";

import "@/chek/parsers/index";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

let n = 0;
/** Unique per test so the verifier's receipt cache never answers for the bank. */
const uniq = (prefix: string) => `${prefix}${String(Date.now()).slice(-6)}${String(++n).padStart(4, "0")}`;


describe("gate: CBE Receipt ID is an opaque token", () => {
  const receipt = {
    verified: true,
    amount: 20000,
    senderName: "Test Payer",
    receiverName: "Test Receiver",
  };

  it("passes a cbe-new receipt whose returned reference is the FT id, not the Receipt ID", () => {
    expect(verificationGate({ ...receipt, reference: "FT26SAMPLE01" }, { referenceIsOpaqueToken: true, requestedReference: "fHCxExampleRcpt01" })).toEqual({ ok: true });
  });

  it("still fails a mismatched reference for a non-opaque bank (legacy CBE FT, Dashen)", () => {
    expect(verificationGate({ ...receipt, reference: "FT00000XXXXX" }, { requestedReference: "FT26SAMPLE01" })).toMatchObject({ ok: false, reason: "reference" });
    expect(verificationGate({ ...receipt, reference: "B22WDTI0000000XX" }, { requestedReference: "B22WDTI00SAMPLE1" })).toMatchObject({ ok: false, reason: "reference" });
  });

  it("the opaque-token exemption does not relax the other checks for cbe-new", () => {
    expect(verificationGate({ ...receipt, amount: 0, reference: "FT26SAMPLE01" }, { referenceIsOpaqueToken: true, requestedReference: "tok123456789" })).toMatchObject({ ok: false, reason: "amount" });
    expect(verificationGate({ verified: true, amount: 5, reference: "FT26SAMPLE01" }, { referenceIsOpaqueToken: true, requestedReference: "tok123456789" })).toMatchObject({ ok: false, reason: "party" });
  });

  it("end to end: bank=cbe with a Receipt ID verifies when CBE returns the FT id", async () => {
    const token = uniq("fHCxGate");
    const fetchMock = vi.fn<(url: string | URL) => Promise<Response>>(async () =>
      new Response(
        JSON.stringify({
          payment: {
            payer: "Test Payer",
            payerAccount: "1****1685",
            receiver: "Test Receiver",
            receiverAccount: "1****6171",
            amount: "20,000.00 ETB",
            dateTime: "2026-05-20T19:29:00",
            referenceNo: "FT26SAMPLE01",
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);
    const r = await verify({ bank: "cbe", reference: token });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(new URL(String(fetchMock.mock.calls[0][0])).host).toBe("mbreciept.cbe.com.et");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.verified).toBe(true);
      expect(r.value.amount).toBe(20000);
    }
  });
});

describe("gate: a Wegagen share id is an opaque token", () => {
  const receipt = {
    verified: true,
    amount: 1250,
    senderName: "Test Payer",
    receiverName: "Test Receiver",
  };
  const REF = "000SAMPSAMPLE100";
  const SHARE_ID = "000SAMPSAMPLE1001000DFTD";

  it("passes a receipt whose reference is the printed Reference No, only a prefix of the share id", () => {
    expect(verificationGate({ ...receipt, reference: REF }, { referenceIsOpaqueToken: true, requestedReference: SHARE_ID })).toEqual({ ok: true });
  });

  it("the exemption does not relax the other checks", () => {
    expect(verificationGate({ ...receipt, amount: 0, reference: REF }, { referenceIsOpaqueToken: true, requestedReference: SHARE_ID })).toMatchObject({ ok: false, reason: "amount" });
    expect(verificationGate({ verified: true, amount: 5, reference: REF }, { referenceIsOpaqueToken: true, requestedReference: SHARE_ID })).toMatchObject({ ok: false, reason: "party" });
  });

  it("a record for another transaction is caught by the parser's prefix check, not by the gate", () => {
    // The gate cannot compare them: the share id never equals the record's
    // reference. WegagenParser.parseRecord refuses a record whose reference
    // is not a prefix of the requested share id (tests/parsers/wegagen.test.ts).
    expect(verificationGate({ ...receipt, reference: "000NEVER260000000" }, { referenceIsOpaqueToken: true, requestedReference: SHARE_ID })).toEqual({ ok: true });
    const body = JSON.stringify({ trnRefNo: "000NEVER260000000", txnAmount: 1250, sender_name: "A", receiver_name: "B" });
    expect(WegagenParser.parseRecord(body, SHARE_ID).parsed.verified).toBe(false);
  });
});

describe("legacy CBE (FT + 8-digit account) still verifies", () => {
  const PDF_TEXT = `Commercial Bank of Ethiopia
Payment / Transaction Information
Payer Mr Test Payer
Account 1****1685
Receiver TEST RECEIVER
Account 1****6171
Transferred Amount 20,000.00 ETB
Payment Date & Time 5/20/2026, 7:29:00 PM
Reference No. (VAT Invoice No) FT26SAMPLE01
Reason / Type of service screen done via Mobile`;

  it("fetches the legacy PDF host once and verifies the stubbed PDF fixture", async () => {
    const fetchMock = vi.fn<(url: string | URL) => Promise<Response>>(async () =>
      new Response("%PDF-1.4 cbe legacy fixture", { status: 200, headers: { "content-type": "application/pdf" } })
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(CBEParser, "extractPdfText").mockResolvedValue(PDF_TEXT);
    const r = await verify({ bank: "cbe", reference: "FT26SAMPLE01", accountNumber: "1000000006171" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe("https://apps.cbe.com.et:100/?id=FT26SAMPLE0100006171");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.verified).toBe(true);
      expect(r.value.amount).toBe(20000);
      expect(r.value.reference).toBe("FT26SAMPLE01");
    }
  });

  it("the legacy path still runs the gate: a PDF for another FT reference is rejected", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("%PDF-1.4 x", { status: 200 })));
    vi.spyOn(CBEParser, "extractPdfText").mockResolvedValue(PDF_TEXT.replace("FT26SAMPLE01", "FT26999ZZZZZ"));
    const r = await verify({ bank: "cbe", reference: "FT26SAMPLE02", accountNumber: "1000000006171" });
    expect(r.ok && r.value.verified).toBeFalsy();
  });

  it("asks for the account (no bank request) when an FT reference comes alone", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const r = await verify({ bank: "cbe", reference: "FT26SAMPLE03" });
    expect(r.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("allowlist derived from the formats", () => {
  it("covers every current and legacy (not deprecated) format host", () => {
    const hosts = allowedHosts();
    for (const bank of getAllBanks()) {
      for (const f of supportedFormats(bank)) {
        const h = templateHost(f.endpoint);
        if (h) expect(hosts.has(h), `${bank.id}/${f.id} ${h}`).toBe(true);
      }
    }
    expect(hosts.has("mbreciept.cbe.com.et")).toBe(true); // CBE current (since 2026-12-24)
    expect(hosts.has("mb.cbe.com.et")).toBe(false); // the old JSON API, 403 since 2026-12-24
    expect(hosts.has("apps.cbe.com.et:100")).toBe(true); // CBE legacy, still tried
    expect(hosts.has("receipt.ebirr.com")).toBe(true); // eBirr tenants
    expect(isAllowedUrl("https://mbreciept.cbe.com.et/api/receipt/x")).toBe(true);
    expect(isAllowedUrl("https://apps.cbe.com.et:100/?id=FT26SAMPLE0100006171")).toBe(true);
  });
});
