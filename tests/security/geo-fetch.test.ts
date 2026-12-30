/**
 * Geo-blocked banks (Telebirr, M-Pesa) get plain requests: no spoofed
 * X-Forwarded-For / X-Real-IP, no pinned bank IPs, and company only for a silent request. The block is on
 * the real source address, so those tricks never helped and made Telebirr
 * take about 33 seconds to fail.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const safeFetchMock = vi.hoisted(() => vi.fn());
vi.mock("@/chek/net/safe-fetch", async (orig) => {
  const actual = await orig<typeof import("@/chek/net/safe-fetch")>();
  return { ...actual, safeFetch: safeFetchMock };
});

import { TelebirrParser } from "@/chek/parsers/telebirr";
import { GEO_RETRY_AFTER_MS, GEO_TIMEOUT_MS } from "@/chek/parsers/base";

describe("geo-blocked fetch", () => {
  beforeEach(() => {
    safeFetchMock.mockReset();
  });

  describe("a silent bank", () => {
    const silent = () => Object.assign(new Error("timed out"), { name: "TimeoutError" });
    const page = { status: 200, body: Buffer.from("<html></html>"), contentType: "text/html" };
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it("gets a second request beside the first, and the first answer counts", async () => {
      safeFetchMock.mockImplementationOnce(() => new Promise(() => {})).mockResolvedValueOnce(page);
      const result = new TelebirrParser().fetchReceipt("CHQ0SAMPLE");
      await vi.advanceTimersByTimeAsync(GEO_RETRY_AFTER_MS - 1);
      expect(safeFetchMock).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect((await result).ok).toBe(true);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(safeFetchMock).toHaveBeenCalledTimes(2);
    });

    it("is given up after six", async () => {
      safeFetchMock.mockImplementation(() => new Promise((_, no) => { setTimeout(() => no(silent()), GEO_TIMEOUT_MS); }));
      const result = new TelebirrParser().fetchReceipt("CHQ0SAMPLE");
      await vi.advanceTimersByTimeAsync(5 * GEO_RETRY_AFTER_MS + GEO_TIMEOUT_MS);
      expect((await result).ok).toBe(false);
      expect(safeFetchMock).toHaveBeenCalledTimes(6);
    });
  });

  it("does not repeat a refused connection, sends no forwarding headers, and returns the fallback link", async () => {
    safeFetchMock.mockImplementation(async () => {
      throw new Error("connect ECONNREFUSED");
    });
    const parser = new TelebirrParser();
    const fallbackUrl = "https://transactioninfo.ethiotelecom.et/receipt/CHQ0SAMPLE";
    const result = await parser.fetchReceipt("CHQ0SAMPLE", undefined, undefined, { fallbackUrl });

    expect(safeFetchMock).toHaveBeenCalledTimes(1);
    const [url, opts] = safeFetchMock.mock.calls[0];
    expect(url).toBe(fallbackUrl);
    expect(opts.timeoutMs).toBe(GEO_TIMEOUT_MS);
    const headerNames = Object.keys(opts.headers).map((h) => h.toLowerCase());
    expect(headerNames).not.toContain("x-forwarded-for");
    expect(headerNames).not.toContain("x-real-ip");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("ENDPOINT_ERROR");
      expect((result.error as { fallbackUrl?: string }).fallbackUrl).toBe(fallbackUrl);
    }
  });

  it("the base parser carries no spoofed IP or pinned bank addresses", () => {
    const src = readFileSync(resolve(__dirname, "../../src/chek/parsers/base.ts"), "utf8");
    expect(src).not.toMatch(/X-Forwarded-For"\s*:/i);
    expect(src).not.toMatch(/X-Real-IP/i);
    expect(src).not.toMatch(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);
  });
});

