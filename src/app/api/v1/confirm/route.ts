import { NextRequest, NextResponse } from "next/server";
import { Verifier, errorPayload, errorToHttpStatus } from "@/lib";
import { RateLimiter, clientIp } from "@/lib/rate-limit";
import { bodyErrorResponse, readJsonCapped } from "@/lib/http/read-body";
import { RATE_LIMITS } from "@/lib/rate-limit-config";
import { PayConfigError, authenticate, parseApiKeys } from "@/lib/pay/auth";
import { claimStoreFromEnv } from "@/lib/pay/claims";
import { confirmPayment, parseExpectation } from "@/lib/pay/confirm";

/**
 * POST /api/v1/confirm: does this receipt pay for this order?
 *
 * For servers only: it needs an API key and sends no CORS headers. The bank is
 * always asked live; the /api/verify cache is never read, so a reversed
 * payment is not accepted from memory.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BODY_BYTES = 16 * 1024;
const verifier = new Verifier();
const perKey = new RateLimiter(RATE_LIMITS.confirm.limit, RATE_LIMITS.confirm.windowMs);
const badKeys = new RateLimiter(RATE_LIMITS.badKey.limit, RATE_LIMITS.badKey.windowMs);

function reply(body: Record<string, unknown>, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}
const refuse = (error: string, status: number, extra: Record<string, unknown> = {}, headers?: Record<string, string>) =>
  reply({ success: false, accepted: false, error, ...extra }, status, headers);

export async function POST(request: NextRequest) {
  try {
    const keys = parseApiKeys(process.env.CHEK_API_KEYS);
    if (keys.length === 0) throw new PayConfigError("CHEK_API_KEYS is not set.");

    const project = authenticate(request.headers.get("authorization"), keys);
    if (!project) {
      const wait = badKeys.check(clientIp(request.headers));
      return wait > 0
        ? refuse("Too many failed attempts. Try again later.", 429, {}, { "Retry-After": String(wait) })
        : refuse("Missing or wrong API key.", 401, {}, { "WWW-Authenticate": "Bearer" });
    }
    const wait = perKey.check(project);
    if (wait > 0) return refuse("Too many requests for this key.", 429, { retryable: true }, { "Retry-After": String(wait) });

    // Read before any bank is asked, so a broken setup never half-works.
    const claims = claimStoreFromEnv();

    let body: Record<string, unknown>;
    try {
      body = await readJsonCapped<Record<string, unknown>>(request, MAX_BODY_BYTES);
    } catch (e) {
      const be = bodyErrorResponse(e);
      if (be) return refuse(be.error, be.status);
      throw e;
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) return refuse("Request body must be a JSON object.", 400);

    const want = parseExpectation(body);
    if (!want.ok) return refuse(want.message, 400, { field: want.field });

    const str = (v: unknown) => (typeof v === "string" ? v : undefined);
    const result = await verifier.verify({
      bank: str(body.bank) ?? "",
      reference: str(body.reference),
      accountNumber: str(body.accountNumber),
      phoneNumber: str(body.phoneNumber),
      qrData: str(body.qrData),
    });
    if (!result.ok) {
      const status = errorToHttpStatus(result.error);
      const payload = errorPayload(result.error);
      // "unconfirmed": the bank could not say either way, which also happens in
      // the first moments after a payment.
      const retryable = status >= 500 || payload.code === "unconfirmed";
      return reply({ ...payload, accepted: false, retryable }, status);
    }

    // The project name is part of the owner, so one project can never take over
    // another's claim by reusing its order id.
    const owner = JSON.stringify([project, want.value.orderId]);
    const decision = await confirmPayment(result.value, want.value, owner, claims);
    return reply({ success: true, ...decision, orderId: want.value.orderId, claims: claims.kind, receipt: result.value }, 200);
  } catch (e) {
    if (e instanceof PayConfigError) {
      console.error(`[confirm] ${e.message}`);
      return refuse("Payment confirmation is not set up on this server.", 503);
    }
    // Only the error's name: messages can carry paths or receipt details.
    console.error(`[confirm] failed: ${e instanceof Error ? e.name : "unknown"}`);
    return refuse("Could not complete the check. Nothing was confirmed; try again.", 503, { retryable: true });
  }
}
