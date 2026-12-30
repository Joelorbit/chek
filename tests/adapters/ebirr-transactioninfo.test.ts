/**
 * eBirr transactioninfo.ebirr.com links (seen on a KAAFI receipt).
 *
 * The host is not in public DNS, so chek's server can never check one. The
 * link is recognised, rebuilt on the fixed host from the validated tenant and
 * digits, and handed back as fallbackUrl with a "not checked" answer. Nothing
 * is fetched. Synthetic receipt numbers only.
 */
import { verify } from "@/chek/verify";
import { describe, it, expect, afterEach, vi } from "vitest";

import { detectBankFromUrl } from "@/chek/input/links";
import { isAllowedUrl } from "@/chek/net/hosts";


import "@/chek/parsers/index";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const LINK = "https://transactioninfo.ebirr.com/kaafimf-Ebirr/receipt/800000000001";

describe("transactioninfo.ebirr.com detection", () => {
  it("recognises a KAAFI link as eBirr, with the link rebuilt on the fixed host", () => {
    expect(detectBankFromUrl(LINK)).toEqual({ bank: "ebirr", reference: "kaafimf-Ebirr/800000000001", localOnlyUrl: LINK });
    // Case and a trailing slash or query in the pasted link do not survive into the rebuilt one.
    expect(detectBankFromUrl("http://TransactionInfo.ebirr.com/KAAFIMF-ebirr/Receipt/800000000001/?x=<script>")?.localOnlyUrl).toBe(LINK);
  });

  it("maps the known eBirr tenants, Siinqee to itself and Coopbank to eBirr", () => {
    expect(detectBankFromUrl("https://transactioninfo.ebirr.com/nib-Ebirr/receipt/800000000002")?.bank).toBe("ebirr");
    expect(detectBankFromUrl("https://transactioninfo.ebirr.com/coopay-Ebirr/receipt/800000000003")?.bank).toBe("ebirr");
    // "coop" is not a tenant (its receipt.ebirr.com route answers 404 "Cannot GET").
    expect(detectBankFromUrl("https://transactioninfo.ebirr.com/coop-Ebirr/receipt/800000000003")).toBeNull();
    expect(detectBankFromUrl("https://transactioninfo.ebirr.com/siinqee-Ebirr/receipt/800000000004")).toMatchObject({
      bank: "siinqee",
      localOnlyUrl: "https://transactioninfo.ebirr.com/siinqee-Ebirr/receipt/800000000004",
    });
  });

  it("rejects unknown tenants, other paths, non-digit ids, ports and look-alike hosts", () => {
    for (const bad of [
      "https://transactioninfo.ebirr.com/evil-Ebirr/receipt/800000000001",
      "https://transactioninfo.ebirr.com/kaafimf/receipt/800000000001",
      "https://transactioninfo.ebirr.com/kaafimf-Ebirr/other/800000000001",
      "https://transactioninfo.ebirr.com/kaafimf-Ebirr/receipt/80000000000x",
      "https://transactioninfo.ebirr.com/kaafimf-Ebirr/receipt/12345",
      "https://transactioninfo.ebirr.com/kaafimf-Ebirr/receipt/800000000001/extra",
      "https://transactioninfo.ebirr.com:8443/kaafimf-Ebirr/receipt/800000000001",
      "https://transactioninfo.ebirr.com.evil.example/kaafimf-Ebirr/receipt/800000000001",
      "https://user:pw@transactioninfo.ebirr.com/kaafimf-Ebirr/receipt/800000000001",
    ]) {
      expect(detectBankFromUrl(bad), bad).toBeNull();
    }
  });

  it("is never on the fetch allowlist", () => {
    expect(isAllowedUrl(LINK)).toBe(false);
  });
});

describe("transactioninfo.ebirr.com through the verifier and API", () => {
  it("answers ENDPOINT_ERROR with the rebuilt link and makes no request", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const v = { verify };
    for (const input of [{ bank: "", reference: LINK }, { bank: "nib", reference: LINK }, { bank: "", qrData: LINK }]) {
      const r = await v.verify(input);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.error.kind).toBe("ENDPOINT_ERROR");
        expect(r.error.kind === "ENDPOINT_ERROR" && r.error.fallbackUrl).toBe(LINK);
        expect(r.error.kind === "ENDPOINT_ERROR" && r.error.message).toMatch(/only opens on Ethiopian networks/);
      }
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
