/** Base parser - shared HTTP client with retries, timeout, geo-block handling. */
import type { ParsedReceipt, HttpResult, Result, ChekError } from "../types";
import { ok, err } from "../types";
import { getBank } from "../banks";
import { checkReference, type Checked } from "../input/check";
import { canonicalReference } from "../input/case";
import { assertAllowedUrl } from "../net/hosts";
import {
  safeFetch,
  describeFetchError,
  isTimeoutError,
  isCertificateError,
  isPlainHttpOnTls,
  MAX_PDF_BYTES,
  MAX_TEXT_BYTES,
  ResponseTooLargeError,
} from "../net/safe-fetch";

/** Total attempts per receipt fetch (first try plus one retry). */
export const MAX_ATTEMPTS = 2;
/** @deprecated kept for callers that read it; equals MAX_ATTEMPTS - 1. */
export const MAX_RETRIES = MAX_ATTEMPTS - 1;
export const RETRY_BACKOFF_MS = 500;
/**
 * Extra tries when the bank's server answered in plain HTTP on its HTTPS port (Siinqee, on about half
 * of all connections since 2026-12-18).
 */
export const MAX_UNSENT_RETRIES = 3;
export const DEFAULT_TIMEOUT_MS = 15000;
export const SLOW_BANK_TIMEOUT_MS = 30000; // CBE legacy PDF endpoint is slow
export const GEO_TIMEOUT_MS = 8000;
export const GEO_RETRY_AFTER_MS = 2000;
export const GEO_TRIES = 6;

export const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";

/** A fetch outcome plus whether trying again could help. */
type Attempt = { result: Result<HttpResult>; retryable: boolean; /** The request never left: no secure connection. */ unsent?: boolean };

export abstract class BaseParser {
  abstract readonly bankId: string;
  abstract readonly bankName: string;
  abstract readonly responseType: "pdf" | "html" | "json";
  /**
   * The bank only answers Ethiopian IPs, so one plain request with a short timeout is made and the
   * receipt link is handed to the user instead.
   */
  get geoBlocked(): boolean {
    return getBank(this.bankId)?.geoBlocked === true;
  }
  /**
   * This bank is looked up by an opaque share token, not by the transaction reference printed on the
   * receipt, so the reference the receipt returns can never equal the requested one and the
   * verification gate's reference check must be skipped for it.
   */
  readonly referenceIsOpaqueToken: boolean = false;
  /**
   * The bank's lookup reference is a plain number (Hijra and Rammis refNo), so the gate treats a
   * printed 000123 and a requested 123 as the same reference.
   */
  readonly referenceIsNumeric: boolean = false;
  /**
   * Read the body as bytes even when responseType is not "pdf" (a bank that may answer with a PDF or
   * with HTML, like CBE Birr).
   */
  readonly binaryResponse: boolean = false;
  /**
   * HTTP statuses that mean "this bank has no receipt for that reference". They become a not-found
   * EXTRACTION_ERROR and are never retried.
   */
  protected readonly notFoundStatuses: readonly number[] = [404];
  /**
   * Attempts per receipt fetch. A bank that counts views per receipt (Siinqee: about five, by another
   * verifier's report) sets 1, so a slow answer is never fetched a second time.
   */
  protected readonly maxAttempts: number = MAX_ATTEMPTS;
  /** Message for a not-found status; a generic one is used when unset. */
  protected readonly notFoundMessage?: string;
  /**
   * Set when this bank's "no such receipt" answer is handled in fetchReceipt, so a body parse() cannot
   * read is the bank answering in an unexpected shape, not a missing receipt.
   */
  readonly unreadableMessage?: string;

  abstract buildUrl(ref: string, account?: string, phone?: string): string;
  abstract parse(data: string | Buffer, contentType: string): ParsedReceipt;
  // Note: parse is sync for simple HTML/JSON parsers. PDF banks use a static async extractPdfText.

  /**
   * Validate and canonicalise a reference before it goes into a URL: capitals for banks whose
   * references are uppercase-only, then the strict charset check.
   */
  normalizeReference(ref: string): Checked<string> {
    return checkReference(canonicalReference(this.bankId, ref, { compact: false }));
  }

  protected get maxBytes(): number {
    return this.responseType === "pdf" || this.binaryResponse ? MAX_PDF_BYTES : MAX_TEXT_BYTES;
  }

  /**
   * Extra request headers a bank's endpoint expects (M-Pesa: Accept and Referer). Merged into every
   * fetch path, after the defaults.
   */
  protected requestHeaders(): Record<string, string> {
    return {};
  }

  /**
   * The bank-specific headers every fetch sends (requestHeaders), for the hourly health probe so it
   * asks the endpoint the same way the parser does.
   */
  probeHeaders(): Record<string, string> {
    return { ...this.requestHeaders() };
  }

  protected get timeoutMs(): number {
    return this.bankId === "cbe" ? SLOW_BANK_TIMEOUT_MS : DEFAULT_TIMEOUT_MS;
  }

  /**
   * Fetch receipt data from the bank endpoint with retries and geo-block handling.
   */
  async fetchReceipt(
    ref: string,
    account?: string,
    phone?: string,
    options?: { fallbackUrl?: string }
  ): Promise<Result<HttpResult>> {
    let url: string;
    try {
      url = this.buildUrl(ref, account, phone);
      assertAllowedUrl(url);
    } catch (e) {
      return err({ kind: "ENDPOINT_ERROR" as const, bank: this.bankName, message: describeFetchError(e) });
    }

    let last: Attempt | undefined;
    const attempts = Math.max(1, Math.min(this.maxAttempts, MAX_ATTEMPTS));
    let unsent = 0;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      last = this.geoBlocked ? await this.fetchGeoBlocked(url) : await this.doFetch(url);
      // A geo-block does not lift on a retry: one attempt, then the fallback link.
      if (last.result.ok || !last.retryable || this.geoBlocked) break;
      if (last.unsent && unsent < MAX_UNSENT_RETRIES) {
        unsent++;
        attempt--;
        await sleep(RETRY_BACKOFF_MS);
        continue;
      }
      if (attempt < attempts) await sleep(RETRY_BACKOFF_MS);
    }
    const result = last!.result;

    if (!result.ok && this.geoBlocked && options?.fallbackUrl && result.error.kind === "ENDPOINT_ERROR") {
      return err({
        kind: "ENDPOINT_ERROR" as const,
        bank: this.bankName,
        message: "This bank only answers networks inside Ethiopia, and chek's server could not reach it. Open the receipt yourself and compare the amount, the receiver and the date.",
        fallbackUrl: options.fallbackUrl,
      });
    }
    return result;
  }

  /** Map an HTTP response to a Result, with the retry decision. */
  protected toAttempt(resp: { status: number; body: Buffer; contentType: string }, notFoundMessage?: string): Attempt {
    if (this.notFoundStatuses.includes(resp.status)) {
      return {
        result: err({
          kind: "EXTRACTION_ERROR" as const,
          bank: this.bankName,
          message: notFoundMessage ?? this.notFoundMessage ?? "Receipt not found. Check the reference number.",
          // The bank says it has no such receipt: a state, not a wording.
          code: "notFound" as const,
        }),
        retryable: false,
      };
    }
    if (resp.status >= 500) {
      return {
        result: err({
          kind: "ENDPOINT_ERROR" as const,
          bank: this.bankName,
          message: `${this.bankName} server is currently unavailable (HTTP ${resp.status}).`,
        }),
        retryable: true,
      };
    }
    if (resp.status < 200 || resp.status >= 300) {
      return {
        result: err({
          kind: "ENDPOINT_ERROR" as const,
          bank: this.bankName,
          message: `${this.bankName} refused the request (HTTP ${resp.status}).`,
        }),
        retryable: false,
      };
    }
    const data = this.responseType === "pdf" || this.binaryResponse ? resp.body : resp.body.toString("utf8");
    return { result: ok({ status: resp.status, data, contentType: resp.contentType }), retryable: false };
  }

  protected networkFailure(e: unknown, fallbackUrl?: string): Attempt {
    const error: ChekError = {
      kind: "ENDPOINT_ERROR",
      bank: this.bankName,
      message: describeFetchError(e),
      ...(fallbackUrl ? { fallbackUrl } : {}),
    };
    // An oversized body, a blocked host or a bad bank certificate will not change on a retry.
    const retryable =
      !(e instanceof ResponseTooLargeError) &&
      !(e instanceof Error && e.name === "HostNotAllowedError") &&
      !isCertificateError(e);
    return { result: err(error), retryable, ...(isPlainHttpOnTls(e) ? { unsent: true } : {}) };
  }

  protected async doFetch(
    url: string,
    headers: Record<string, string> = { "User-Agent": BROWSER_UA, ...this.requestHeaders() }
  ): Promise<Attempt> {
    try {
      const resp = await safeFetch(url, { headers, timeoutMs: this.timeoutMs, maxBytes: this.maxBytes });
      return this.toAttempt(resp);
    } catch (e) {
      return this.networkFailure(e);
    }
  }

  /**
   * Telebirr usually answers in a second, but many requests never get an answer. So a silent
   * request gets company: another one every 2 seconds, six at most, and the first answer counts.
   */
  private fetchGeoBlocked(url: string): Promise<Attempt> {
    const options = { headers: { "User-Agent": BROWSER_UA, ...this.requestHeaders() }, timeoutMs: GEO_TIMEOUT_MS, maxBytes: this.maxBytes };
    return new Promise((resolve) => {
      let started = 0;
      let failed = 0;
      let timer: NodeJS.Timeout | undefined;
      const finish = (attempt: Attempt) => {
        clearTimeout(timer);
        resolve(attempt);
      };
      const ask = () => {
        started++;
        if (started < GEO_TRIES) timer = setTimeout(ask, GEO_RETRY_AFTER_MS);
        safeFetch(url, options).then(
          (resp) => finish(this.toAttempt(resp)),
          (e) => {
            if (!isTimeoutError(e) || ++failed === GEO_TRIES) finish(this.networkFailure(e, url));
          },
        );
      };
      ask();
    });
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
