/**
 * Bunna Bank: receipt links and the receipt QR, the base64 token, the JSON
 * envelope, account masking, and the verify / batch / health paths around
 * them. All data is synthetic (tests/fixtures/bunna/records.ts).
 */
import { verify } from "@/chek/verify";
import { describe, it, expect, afterEach, vi } from "vitest";
import { detectBankFromUrl, bunnaTokenFromHash } from "@/chek/input/links";
import { BunnaParser, checkBunnaToken, maskBunnaAccount } from "@/chek/parsers/bunna";
import { getParser } from "@/chek/parsers/registry";

import { isAllowedUrl } from "@/chek/net/hosts";
import { verificationGate } from "@/chek/gate";

import "@/chek/parsers/index";
import {
  SYNTH_BUNNA_API,
  SYNTH_BUNNA_FAILURE,
  SYNTH_BUNNA_LINK,
  SYNTH_BUNNA_PAGE,
  SYNTH_BUNNA_QR,
  SYNTH_BUNNA_RECEIPT,
  SYNTH_BUNNA_SUCCESS,
  SYNTH_BUNNA_TOKEN,
  json,
} from "../fixtures/bunna/records";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});


/** fetch stub answering every request with `body`, recording the URLs. */
function stubFetch(body: string, status = 200) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      calls.push(String(url));
      return new Response(body, { status, headers: { "content-type": "application/json" } });
    })
  );
  return calls;
}

describe("detectBankFromUrl: Bunna links and QR", () => {
  it("reads the token from a shared link, slashes and all", () => {
    const d = detectBankFromUrl(SYNTH_BUNNA_LINK);
    expect(d?.bank).toBe("bunna");
    expect(checkBunnaToken(d!.reference)).toEqual({ ok: true, value: SYNTH_BUNNA_TOKEN });
  });

  it("reads the receipt QR (site root, #/receipt-v2/) and #/receipt/", () => {
    for (const link of [SYNTH_BUNNA_QR, SYNTH_BUNNA_PAGE, SYNTH_BUNNA_PAGE.replace("/receipt/#/", "/receipt/#/receipt/"), SYNTH_BUNNA_PAGE.replace("/receipt/#/", "/receipt#/")]) {
      const d = detectBankFromUrl(link);
      expect(d?.bank, link).toBe("bunna");
      expect(checkBunnaToken(d!.reference), link).toEqual({ ok: true, value: SYNTH_BUNNA_TOKEN });
    }
  });

  it("only recognises exactly online.bunnabanksc.com and receipt routes", () => {
    const frag = `#/${encodeURIComponent(SYNTH_BUNNA_TOKEN)}`;
    expect(detectBankFromUrl(`https://evil.example/receipt/${frag}`)).toBeNull();
    expect(detectBankFromUrl(`https://online.bunnabanksc.com.evil.example/receipt/${frag}`)).toBeNull();
    expect(detectBankFromUrl(`https://x.online.bunnabanksc.com/receipt/${frag}`)).toBeNull();
    expect(detectBankFromUrl(`https://online.bunnabanksc.com/internet-banking/${frag}`)).toBeNull();
    expect(detectBankFromUrl("https://online.bunnabanksc.com/receipt/")).toBeNull();
    expect(detectBankFromUrl("https://online.bunnabanksc.com/receipt/#/")).toBeNull();
    expect(detectBankFromUrl("https://online.bunnabanksc.com/receipt/#/feedback/abc")).toBeNull();
    expect(detectBankFromUrl(`https://user:pw@online.bunnabanksc.com/receipt/${frag}`)).toBeNull();
  });

  it("bunnaTokenFromHash joins segments like Bunna's router", () => {
    expect(bunnaTokenFromHash("#/a/b/c")).toBe("a/b/c");
    expect(bunnaTokenFromHash("#/receipt-v2/a%2Fb")).toBe("a%2Fb");
    expect(bunnaTokenFromHash("#/receipt")).toBeNull();
    expect(bunnaTokenFromHash("")).toBeNull();
  });
});

describe("Bunna token", () => {
  it("canonicalises URL-encoded, space-for-plus, base64url and unpadded forms", () => {
    const want = { ok: true, value: SYNTH_BUNNA_TOKEN };
    expect(checkBunnaToken(` ${SYNTH_BUNNA_TOKEN} `)).toEqual(want);
    expect(checkBunnaToken(encodeURIComponent(SYNTH_BUNNA_TOKEN))).toEqual(want);
    expect(checkBunnaToken(SYNTH_BUNNA_TOKEN.replace(/\+/g, " "))).toEqual(want);
    expect(checkBunnaToken(SYNTH_BUNNA_TOKEN.replace(/\+/g, "-").replace(/\//g, "_"))).toEqual(want);
    expect(checkBunnaToken(SYNTH_BUNNA_TOKEN.replace(/=+$/, ""))).toEqual(want);
  });

  it("rejects transaction numbers, short or long tokens and non-base64", () => {
    for (const bad of ["", "BB00001", "abc", "AAAAAAAAAAAAAAAAAAAA", "A".repeat(400), "%E0%A4%A", "../etc/passwd", `${SYNTH_BUNNA_TOKEN}?x=1`, "a=b", "A".repeat(42) + "B="]) {
      expect(checkBunnaToken(bad).ok, bad).toBe(false);
    }
    expect(checkBunnaToken("BB00001")).toMatchObject({ message: expect.stringMatching(/transaction number/) });
  });

  it("builds the JSON URL on the fixed host with the token encoded", () => {
    const p = getParser("bunna")!;
    expect(p.buildUrl(SYNTH_BUNNA_TOKEN)).toBe(SYNTH_BUNNA_API);
    expect(() => p.buildUrl("BB00001")).toThrow();
    expect(isAllowedUrl(SYNTH_BUNNA_API)).toBe(true);
    expect(isAllowedUrl(SYNTH_BUNNA_API.replace("https:", "http:"))).toBe(false);
    expect(BunnaParser.receiptPageUrl(SYNTH_BUNNA_TOKEN)).toBe(SYNTH_BUNNA_PAGE);
  });
});

describe("maskBunnaAccount", () => {
  it("keeps Bunna's own mask and masks an account that arrives unmasked", () => {
    expect(maskBunnaAccount("1000*****0001")).toBe("1000*****0001");
    expect(maskBunnaAccount("1000123450001")).toBe("1********0001");
    expect(maskBunnaAccount("12345")).toBe("*****");
    // Partly masked, or masked in a way that shows more than 4 a side: remasked.
    expect(maskBunnaAccount("1000123*450001")).toBe("1*********0001");
    expect(maskBunnaAccount("10001*****00012")).toBe("1**********0012");
    expect(maskBunnaAccount("10*00*01")).toBe("1***0*01");
    expect(maskBunnaAccount(null)).toBeUndefined();
  });
});

describe("BunnaParser.parseAdvice", () => {
  it("maps payer, receiver, amount, date and reference; fee fields stay out", () => {
    const { parsed, notFound } = BunnaParser.parseAdvice(json(SYNTH_BUNNA_SUCCESS));
    expect(notFound).toBe(false);
    expect(parsed).toMatchObject({
      verified: true,
      senderName: "TEST PAYER ONE",
      senderAccount: "1000*****0001",
      receiverName: "Telebirr",
      receiverAccount: "9000*****0002",
      amount: 1250,
      currency: "ETB",
      date: "2026-10-01",
      reference: "BB00001",
    });
    for (const k of ["transactionType", "serviceFee", "serviceFeeVat", "totalPaid"]) expect(k in parsed, k).toBe(false);
    expect(parsed.raw).not.toContain("TEST PAYER ONE");
    expect(verificationGate(parsed, { referenceIsOpaqueToken: true, requestedReference: SYNTH_BUNNA_TOKEN })).toEqual({ ok: true });
  });

  it("masks unmasked accounts everywhere, raw included", () => {
    const { parsed } = BunnaParser.parseAdvice(json({ status: "SUCCESS", receipt: { ...SYNTH_BUNNA_RECEIPT, drAccount: "1000123450001" } }));
    expect(parsed.senderAccount).toBe("1********0001");
    expect(parsed.raw).not.toContain("1000123450001");
  });

  it("FAILURE is not found; other bodies are unreadable; zero amounts fail the gate", () => {
    expect(BunnaParser.parseAdvice(json(SYNTH_BUNNA_FAILURE))).toEqual({ parsed: { verified: false }, notFound: true });
    for (const body of ["<html>", "null", "[]", json({ status: "SUCCESS" }), json({ status: "PENDING", receipt: SYNTH_BUNNA_RECEIPT })]) {
      expect(BunnaParser.parseAdvice(body), body).toEqual({ parsed: { verified: false }, notFound: false });
    }
    const zero = BunnaParser.parseAdvice(json({ status: "SUCCESS", receipt: { ...SYNTH_BUNNA_RECEIPT, amount: 0 } })).parsed;
    expect(verificationGate(zero, { referenceIsOpaqueToken: true })).toMatchObject({ ok: false, reason: "amount" });
  });
});

describe("Verifier: Bunna", () => {
  it("a link verifies; sourceUrl is the public receipt page", async () => {
    const calls = stubFetch(json(SYNTH_BUNNA_SUCCESS));
    const r = await verify({ bank: "", reference: SYNTH_BUNNA_LINK });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(calls).toEqual([SYNTH_BUNNA_API]);
    expect(r.value).toMatchObject({ verified: true, bankCode: "bunna", reference: "BB00001", sourceUrl: SYNTH_BUNNA_PAGE, amount: 1250 });
    expect("raw" in r.value).toBe(false);
  });

  it("the receipt QR verifies the same way", async () => {
    stubFetch(json(SYNTH_BUNNA_SUCCESS));
    const r = await verify({ bank: "", reference: SYNTH_BUNNA_QR });
    expect(r.ok && r.value.verified).toBe(true);
  });

  it("FAILURE is not confirmed, never fake, and links Bunna's page", async () => {
    stubFetch(json(SYNTH_BUNNA_FAILURE));
    const r = await verify({ bank: "", reference: SYNTH_BUNNA_LINK });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.kind).toBe("EXTRACTION_ERROR");
    expect("message" in r.error && r.error.message).toMatch(/did not return a receipt/);
    expect("message" in r.error && r.error.message).not.toMatch(/fake/i);
    expect("checkedUrl" in r.error && r.error.checkedUrl).toBe(SYNTH_BUNNA_PAGE);
  });

  it("a transaction number is rejected before any request", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const r = await verify({ bank: "bunna", reference: "BB00001" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.kind).toBe("REF_ERROR");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
