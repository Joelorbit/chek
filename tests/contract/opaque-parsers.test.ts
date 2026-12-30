/**
 * Where "the reference this bank is looked up by is not the reference printed
 * on the receipt" lives: on the parser (the only place that knows how its own
 * bank is looked up), passed into the gate as a flag, with the list of which
 * parsers set it shared with the Python SDK through
 * sdks/fixtures/api-contract.json (gate.opaqueLookupParsers).
 *
 * Three copies of that list, one comparison each, plus the same treatment for
 * geoBlocked: declared once in the manifest, read by BaseParser, never
 * re-declared by a parser.
 */
import { describe, it, expect } from "vitest";
import "@/chek/parsers/index";
import { getParser, getRegisteredBankIds } from "@/chek/parsers/registry";
import { getAllBanks } from "@/chek/banks";
import { verificationGate } from "@/chek/gate";
import { CBEParser, CBENewParser } from "@/chek/parsers/cbe";
import { TelebirrParser } from "@/chek/parsers/telebirr";
import { MpesaParser } from "@/chek/parsers/mpesa";


const contract = { gate: { opaqueLookupParsers: ["awash", "ebirr", "siinqee-ebirr", "cbe-new", "zamzam", "bunna", "wegagen", "zemen", "kaafi", "abay"] } };

const parsers = () => getRegisteredBankIds().map((id) => getParser(id)!);

describe("gate.opaqueLookupParsers", () => {
  it("is exactly the parsers that carry referenceIsOpaqueToken", () => {
    const flagged = parsers()
      .filter((p) => p.referenceIsOpaqueToken)
      .map((p) => p.bankId)
      .sort();
    expect(flagged).toEqual([...contract.gate.opaqueLookupParsers].sort());
  });

  it("names a registered parser for every entry", () => {
    for (const id of contract.gate.opaqueLookupParsers) {
      expect(getParser(id), id).toBeDefined();
    }
  });


  it("the flag is what makes the gate skip the reference match", () => {
    const receipt = {
      verified: true,
      amount: 100,
      senderName: "Payer",
      receiverName: "Receiver",
      reference: "PRINTED123",
    };
    for (const id of contract.gate.opaqueLookupParsers) {
      const parser = getParser(id)!;
      expect(
        verificationGate(receipt, { referenceIsOpaqueToken: parser.referenceIsOpaqueToken, requestedReference: "SHARETOKEN" }),
        id
      ).toEqual({ ok: true });
      // Without the flag the same receipt is rejected: the exemption can only
      // come from the parser saying so.
      expect(verificationGate(receipt, { requestedReference: "SHARETOKEN" }), id).toMatchObject({
        ok: false,
        reason: "reference",
      });
    }
  });
});

describe("geoBlocked is declared in the manifest and read by the parser", () => {
  it("the manifest declares exactly Telebirr and M-Pesa", () => {
    const declared = getAllBanks()
      .filter((b) => b.geoBlocked === true)
      .map((b) => b.id)
      .sort();
    expect(declared).toEqual(["mpesa", "telebirr"]);
  });

  it("the two banks that answer only in Ethiopia report it, the others do not", () => {
    expect(new TelebirrParser().geoBlocked).toBe(true);
    expect(new MpesaParser().geoBlocked).toBe(true);
    expect(new CBEParser().geoBlocked).toBe(false);
    expect(new CBENewParser().geoBlocked).toBe(false);
  });

});
