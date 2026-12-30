/**
 * When BOA answers but has no receipt: the typed-input hint (try the source
 * account) and the bank page chek checked (checkedUrl), through the API,
 * the batch route and the verdict card.
 */
import { verify } from "@/chek/verify";
import { BOA_NOT_FOUND, BOA_UNREADABLE } from "@/chek/read";
import { describe, it, expect, afterEach, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const invalid = () =>
  vi.fn(async () => new Response(JSON.stringify({ body: [{ "Payer's Name": "Invalid reference number" }] }), { status: 200 }));
const CHECKED = "https://cs.bankofabyssinia.com/api/onlineSlip/getDetails/?id=FT26SAMPLE0706171";


describe("BOA not found", () => {
  it("a typed lookup says to try the source account and carries the page it checked", async () => {
    vi.stubGlobal("fetch", invalid());
    const r = await verify({ bank: "boa", reference: "FT26SAMPLE07", accountNumber: "06171" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.kind).toBe("EXTRACTION_ERROR");
      if (r.error.kind === "EXTRACTION_ERROR") {
        expect(r.error.message).toBe(BOA_NOT_FOUND);
        // The state the verdict switches on travels as data, not as wording.
        expect(r.error.code).toBe("notFound:otherAccount");
        expect(r.error.checkedUrl).toBe(CHECKED);
      }
    }
  });

  it("an unreadable BOA answer is unconfirmed, not a no-record", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{not json", { status: 200 })));
    const r = await verify({ bank: "boa", reference: "FT26SAMPLE07", accountNumber: "06171" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.kind).toBe("ENDPOINT_ERROR");
      expect("message" in r.error && r.error.message).toBe(BOA_UNREADABLE);
    }
  });
});
