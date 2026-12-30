import { describe, expect, it } from "vitest";
import { readAmount, stampFor } from "@/ui/ask";

const real = { verified: true, amount: 1250, currency: "ETB" };

describe("the stamp", () => {
  it("is good only for a receipt the bank confirmed", () => {
    expect(stampFor(real).tone).toBe("good");
    expect(stampFor(real, 1250).tone).toBe("good");
    for (const a of [{ ...real, decodedOnly: true }, { ...real, verified: false }, { verified: false, code: "notFound" }, { verified: false, code: "unreachable" }, { verified: false }]) {
      expect(stampFor(a).tone).not.toBe("good");
    }
  });

  it("is bad for another amount or currency than expected", () => {
    expect(stampFor(real, 1250.01).word).toBe("Wrong amount");
    expect(stampFor({ ...real, currency: "USD" }, 1250).tone).toBe("bad");
  });

  it("reads the expected amount or refuses it, never ignores it", () => {
    expect(readAmount("")).toBeUndefined();
    expect(readAmount(" 1,250.50 ETB")).toBe(1250.5);
    expect(readAmount("1250 birr")).toBe(1250);
    for (const bad of ["abc", "0", "-5", "12.345", "1e3"]) expect(readAmount(bad)).toBeNull();
  });
});
