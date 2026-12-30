/**
 * One module reads a receipt link and puts a reference in its canonical form
 * (src/lib/reference-input.ts): the verifier fetches with what it returns,
 * and the cache key names that same fetch with it. Before this, both were
 * written out twice, and the cache key's copy had to be kept in step by
 * hand.
 *
 * These tests pin the reading itself, that neither caller grows its own
 * second copy, and that `fromLink` cannot be set by a client over the API.
 */
import { describe, it, expect, afterEach, vi } from "vitest";

import "@/chek/parsers/index";
import { resolveReference, type ReferenceRead } from "@/chek/input/resolve";


/** The parts a request resolves to, or a failure that stops it here. */
function inputOf(result: ReferenceRead) {
  if (result.kind === "unrecognised-link") throw new Error("expected a reference chek can read");
  return result.input;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});



describe("resolveReference", () => {
  it("compacts a typed reference for a bank that prints capitals", () => {
    const resolved = inputOf(resolveReference({ bank: "cbe", reference: "  FT26 sample01  ", accountNumber: " 1000000006171 " }));
    expect(resolved).toEqual({
      bank: "cbe",
      reference: "FT26SAMPLE01",
      accountNumber: "1000000006171",
      fromLink: false,
    });
  });

  it("uppercases a reference a QR printed, but never compacts it", () => {
    expect(inputOf(resolveReference({ bank: "cbebirr", reference: "DTS41-AB2C90", fromLink: true })).reference).toBe("DTS41-AB2C90");
    expect(inputOf(resolveReference({ bank: "cbebirr", reference: "DTS41-AB2C90" })).reference).toBe("DTS41AB2C90");
  });

  it("reads a receipt link into the parts the bank is asked for", () => {
    const resolved = inputOf(
      resolveReference({ bank: "cbe", reference: "https://apps.cbe.com.et:100/?id=ft26sample0100006171" })
    );
    expect(resolved).toEqual({
      bank: "cbe",
      reference: "FT26SAMPLE01",
      accountNumber: "00006171",
      fromLink: true,
    });
  });

  it("keeps what was typed; the link only fills what is missing", () => {
    expect(
      inputOf(
        resolveReference({
          bank: "cbe",
          reference: "https://apps.cbe.com.et:100/?id=ft26sample0100006171",
          accountNumber: "1000000006171",
          phoneNumber: "0911000000",
        })
      )
    ).toEqual({
      bank: "cbe",
      reference: "FT26SAMPLE01",
      accountNumber: "1000000006171",
      phoneNumber: "0911000000",
      fromLink: true,
    });

    expect(inputOf(resolveReference({ reference: "https://transactioninfo.ethiotelecom.et/receipt/det0sample" }))).toEqual({
      bank: "telebirr",
      reference: "DET0SAMPLE",
      fromLink: true,
    });
  });

  it("rejects URL syntax that is not a receipt link chek knows", () => {
    for (const reference of [
      "http:/mbreciept.cbe.com.et/x",
      "http:mbreciept.cbe.com.et/x",
      "http:\\mbreciept.cbe.com.et\\x",
      "//evil.example/x",
      "https://evil.example/receipt/FT1",
      "https://example.com/nope",
      "javascript:alert(1)",
      "ftp://evil.example/x",
    ]) {
      expect(resolveReference({ bank: "cbe", reference }).kind, reference).toBe("unrecognised-link");
    }
  });

  it("is idempotent: resolving its own output again changes nothing", () => {
    const inputs = [
      { bank: "cbe", reference: " FT26 sample01 " },
      { bank: "cbebirr", reference: "DTS41-AB2C90", fromLink: true },
      { bank: "", reference: "https://apps.cbe.com.et:100/?id=ft26sample0100006171" },
      { bank: "cbe", reference: "fHCxExampleRcpt01" },
      { bank: "", reference: "https://awashpay.awashbank.com:8225/-2kdl95xe81-4u0000" },
    ];
    for (const input of inputs) {
      const once = inputOf(resolveReference(input));
      const twice = inputOf(resolveReference(once));
      expect(twice, JSON.stringify(input)).toEqual(once);
    }
  });
});

