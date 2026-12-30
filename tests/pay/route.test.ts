import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/v1/confirm/route";
import { Verifier } from "@/lib";
import { ok, err, type Receipt } from "@/lib/core/types";
import { authenticate, generateKey, hashKey, parseApiKeys } from "@/lib/pay/auth";
import { FileClaimStore, RedisClaimStore, claimStoreFromEnv } from "@/lib/pay/claims";

const KEY = generateKey();
const OTHER = generateKey();
const entry = (name: string, key: string) => `${name}:${hashKey(key).toString("hex")}`;

const paid: Receipt = {
  verified: true, bank: "Commercial Bank of Ethiopia", bankCode: "cbe", reference: "FT26SAMPLE01", bankReference: "FT26SAMPLE01",
  sourceUrl: "https://mbreciept.cbe.com.et/x", senderName: "ABEBE KEBEDE", receiverName: "TIGIST ALEMU", receiverAccount: "1****6171",
  amount: 1250.5, currency: "ETB", date: "2026-10-03 09:05", transactionStatus: "COMPLETED",
};
const order = {
  bank: "cbe", reference: "https://mbreciept.cbe.com.et/fHCxExampleRcpt01", orderId: "1001", amount: 1250.5,
  paidAfter: "2026-10-03T09:00:00+03:00", receivers: [{ name: "Tigist Alemu", account: "1000000006171" }],
};

let dir: string;
let ip = 0;
const call = async (body: unknown, key: string | null = KEY, headers: Record<string, string> = {}) => {
  const resp = await POST(
    new NextRequest("https://chek.shees.pro.et/api/v1/confirm", {
      method: "POST",
      headers: { "x-real-ip": `10.9.${ip >> 8}.${ip++ & 255}`, ...(key ? { authorization: `Bearer ${key}` } : {}), ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  return { status: resp.status, headers: resp.headers, body: await resp.json() };
};

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.parse("2026-10-03T12:00:00+03:00"), toFake: ["Date"] });
  dir = await mkdtemp(path.join(tmpdir(), "chek-claims-"));
  vi.stubEnv("CHEK_API_KEYS", `${entry("shop", KEY)},${entry("other", OTHER)}`);
  vi.stubEnv("CHEK_CLAIMS_DIR", dir);
  vi.stubEnv("CHEK_CLAIMS", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});
const bankSays = (r = ok(paid) as Awaited<ReturnType<Verifier["verify"]>>) => vi.spyOn(Verifier.prototype, "verify").mockResolvedValue(r);

describe("POST /api/v1/confirm", () => {
  it("accepts once, repeats for the same order, refuses any other order or project", async () => {
    bankSays();
    expect(await call(order)).toMatchObject({ status: 200, body: { success: true, accepted: true, alreadyConfirmed: false, receiptId: "cbe:FT26SAMPLE01" } });
    expect(await call(order)).toMatchObject({ body: { accepted: true, alreadyConfirmed: true } });
    expect(await call({ ...order, orderId: "1002" })).toMatchObject({ body: { accepted: false, reasons: ["already_used"] } });
    expect(await call(order, OTHER)).toMatchObject({ body: { accepted: false, reasons: ["already_used"] } });
  });

  it("20 orders racing for one receipt: exactly one wins", async () => {
    bankSays();
    const all = await Promise.all(Array.from({ length: 20 }, (_, i) => call({ ...order, orderId: `race-${i}` })));
    expect(all.filter((r) => r.body.accepted)).toHaveLength(1);
  });

  it("asks the bank every time", async () => {
    const spy = bankSays();
    await call(order);
    await call(order);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("no key, a wrong key and a lookalike get 401 and no bank request", async () => {
    const spy = bankSays();
    for (const k of [null, generateKey(), "chek_", `${KEY}x`, KEY.toLowerCase()]) expect((await call(order, k)).status).toBe(401);
    expect(spy).not.toHaveBeenCalled();
  });

  it("limits wrong keys per address", async () => {
    const from = { "x-real-ip": "203.0.113.9" };
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await call(order, generateKey(), from)).status);
    expect(codes.slice(0, 10).every((c) => c === 401)).toBe(true);
    expect(codes.at(-1)).toBe(429);
  });

  it("refuses to run without keys or without a claim store", async () => {
    const spy = bankSays();
    vi.stubEnv("CHEK_API_KEYS", "");
    expect((await call(order)).status).toBe(503);
    vi.stubEnv("CHEK_API_KEYS", "shop:nothex");
    expect((await call(order)).status).toBe(503);
    vi.stubEnv("CHEK_API_KEYS", entry("shop", KEY));
    vi.stubEnv("CHEK_CLAIMS_DIR", "");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    expect((await call(order)).status).toBe(503);
    expect(spy).not.toHaveBeenCalled();
  });

  it("an unwritable claim store is a 503, never accepted", async () => {
    bankSays();
    vi.stubEnv("CHEK_CLAIMS_DIR", "/dev/null/claims");
    expect(await call(order)).toMatchObject({ status: 503, body: { accepted: false, retryable: true } });
  });

  it("a bank that does not answer is retryable; one that says no is not", async () => {
    bankSays(err({ kind: "ENDPOINT_ERROR", bank: "CBE", message: "down" }));
    expect(await call(order)).toMatchObject({ status: 502, body: { accepted: false, retryable: true } });
    bankSays(err({ kind: "EXTRACTION_ERROR", bank: "CBE", message: "none", code: "notFound" }));
    expect(await call(order)).toMatchObject({ status: 422, body: { accepted: false, retryable: false } });
    bankSays(err({ kind: "EXTRACTION_ERROR", bank: "CBE", message: "cannot say", code: "unconfirmed" }));
    expect(await call(order)).toMatchObject({ status: 422, body: { accepted: false, retryable: true } });
  });

  it.each([["{", 400], ["[]", 400], ["null", 400], ["{}", 400], [`{"a":"${"x".repeat(17_000)}"}`, 413]])("bad body %#", async (raw, status) => {
    expect(await call(raw)).toMatchObject({ status, body: { accepted: false } });
  });

  it("is never cached and never opened to browsers", async () => {
    bankSays();
    const { headers } = await call(order);
    expect(headers.get("cache-control")).toBe("no-store");
    expect(headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("keys", () => {
  it("stores hashes only and rejects typos", () => {
    const keys = parseApiKeys(entry("shop", KEY));
    expect(authenticate(`Bearer ${KEY}`, keys)).toBe("shop");
    expect(authenticate(`Basic ${KEY}`, keys)).toBeNull();
    expect(authenticate(`Bearer ${hashKey(KEY).toString("hex")}`, keys)).toBeNull();
    expect(() => parseApiKeys(`shop:${KEY}`)).toThrow();
  });
});

describe("claim stores", () => {
  it("file: keeps only hashes, leaves no temp files, survives a restart", async () => {
    expect(await new FileClaimStore(dir).claim("cbe:FT1", "shop/1")).toBe("new");
    expect(await new FileClaimStore(dir).claim("cbe:FT1", "shop/1")).toBe("same-order");
    expect(await new FileClaimStore(dir).claim("cbe:FT1", "shop/2")).toBe("used");
    const files = (await readdir(dir, { recursive: true, withFileTypes: true })).filter((f) => f.isFile());
    expect(files).toHaveLength(1);
    expect(files[0].name).toMatch(/^[0-9a-f]{64}$/);
    expect(await readFile(path.join(files[0].parentPath, files[0].name), "utf8")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("redis: SET NX decides, and errors are thrown", async () => {
    const db = new Map<string, string>();
    vi.stubGlobal("fetch", async (_u: string, init: RequestInit) => {
      const [cmd, k, v] = JSON.parse(String(init.body)) as string[];
      if (cmd === "GET") return Response.json({ result: db.get(k) ?? null });
      if (db.has(k)) return Response.json({ result: null });
      db.set(k, v);
      return Response.json({ result: "OK" });
    });
    const s = new RedisClaimStore("https://x.upstash.io", "t");
    expect([await s.claim("a", "1"), await s.claim("a", "1"), await s.claim("a", "2")]).toEqual(["new", "same-order", "used"]);
    vi.stubGlobal("fetch", async () => Response.json({ error: "WRONGPASS" }, { status: 401 }));
    await expect(s.claim("b", "1")).rejects.toThrow();
  });

  it("config: nothing set, a relative path or plain http is refused", () => {
    expect(() => claimStoreFromEnv({})).toThrow();
    expect(() => claimStoreFromEnv({ CHEK_CLAIMS_DIR: "claims" })).toThrow();
    expect(() => claimStoreFromEnv({ CHEK_CLAIMS: "off" })).toThrow();
    expect(() => claimStoreFromEnv({ UPSTASH_REDIS_REST_URL: "http://x", UPSTASH_REDIS_REST_TOKEN: "t" })).toThrow();
    expect(claimStoreFromEnv({ CHEK_CLAIMS: "caller" }).kind).toBe("caller");
  });
});
