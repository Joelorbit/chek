/**
 * Tests for manifest loader.
 */
import { describe, it, expect } from "vitest";
import { getBank, getAllBanks } from "@/chek/banks";

describe("manifest loader", () => {
  it("loads 18 banks and CBE's second format", () => {
    expect(getAllBanks().length).toBe(19);
  });

  it("finds bank by id (case insensitive)", () => {
    const cbe = getBank("CBE");
    expect(cbe).toBeDefined();
    expect(cbe!.name).toBe("Commercial Bank of Ethiopia");
  });

  it("finds bank by lowercase id", () => {
    const telebirr = getBank("telebirr");
    expect(telebirr).toBeDefined();
    expect(telebirr!.type).toBe("mobile");
  });

  it("returns undefined for unknown bank", () => {
    expect(getBank("unicorn")).toBeUndefined();
  });

  it("all banks have required fields", () => {
    for (const bank of getAllBanks()) {
      expect(bank.id).toBeTruthy();
      expect(bank.name).toBeTruthy();
      expect(bank.parser).toBeTruthy();
      expect(bank.endpoint).toBeTruthy();
      expect(bank.color).toBeTruthy();
      expect(bank.type).toMatch(/^(bank|wallet|mobile)$/);
    }
  });
});
