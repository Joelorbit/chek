/** How Check talks to banks: only to them, never for long, and never to somebody who pretends to be one. */
import { createPublicKey } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ask, askPatiently, BadCertificate } from "@/check/net/fetch";
import { PIN_END, trusted } from "@/check/net/pins";
import { callerOf, RateLimiter } from "@/check/net/rate-limit";

vi.mock("node:timers/promises", () => import("./quick"));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const URL_ = "https://receipts.dashenbanksc.com/receipt/B22WDTI263650001";
const broken = (code: string) => Object.assign(new TypeError("fetch failed"), { cause: { code } });
const slow = () => new DOMException("The operation timed out", "TimeoutError");

type Said = Response | Error | ((url: URL, init: RequestInit) => Response | Promise<Response>);

/** Gives these answers in turn, the last one from then on. */
function says(...answers: Said[]) {
  const asked: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: URL, init: RequestInit) => {
    const said = answers[Math.min(asked.length, answers.length - 1)];
    asked.push({ url: String(url), init });
    if (said instanceof Error) throw said;
    return said instanceof Response ? said.clone() : said(url, init);
  });
  return asked;
}
const to = (location: string) => new Response(null, { status: 302, headers: { location } });

describe("asking a bank", () => {
  it("goes nowhere else", async () => {
    const asked = says(new Response("x"));
    for (const url of ["http://receipts.dashenbanksc.com/", "https://receipts.dashenbanksc.com:8443/", "https://receipts.dashenbanksc.com.evil.et/", "https://a@receipts.dashenbanksc.com/", "https://127.0.0.1/", "https://[::1]/", "file:///etc/passwd"]) {
      await expect(ask(url, { tries: 1 }), url).rejects.toThrow();
    }
    expect(asked).toEqual([]);
  });

  it("follows a redirect only to a bank, and tells the second bank nothing about the first", async () => {
    for (const url of ["https://evil.et/", "http://receipts.dashenbanksc.com/", "//169.254.169.254/latest", "file:///etc/passwd"]) {
      const asked = says(to(url));
      await expect(ask(URL_, { tries: 1 })).rejects.toThrow();
      expect(asked).toHaveLength(1);
    }
    const asked = says(to("/next"), to("https://share.zemenbank.com/ft/1"), new Response("ok"));
    expect(String((await ask(URL_, { headers: { Referer: "x" } })).body)).toBe("ok");
    expect(asked.map(({ init }) => "Referer" in (init.headers as object))).toEqual([true, true, false]);
    says(to("/again"));
    await expect(ask(URL_, { tries: 1 })).rejects.toThrow("Too many redirects");
  });

  it("stops reading what is too large", async () => {
    let sent = 0;
    const flood = () => new Response(new ReadableStream({ pull(to) { if (++sent > 50) to.close(); else to.enqueue(new Uint8Array(64 * 1024)); } }));
    says(flood);
    await expect(ask(URL_, { tries: 1, maxBytes: 256 * 1024 })).rejects.toThrow("Too large");
    expect(sent).toBeLessThan(10);
  });

  it("asks once more when the bank fails, and not when it says no", async () => {
    const no = says(new Response("", { status: 404 }));
    expect((await ask(URL_, {})).status).toBe(404);
    expect(no).toHaveLength(1);

    const hiccup = says(new Response("", { status: 503 }), broken("ECONNRESET"), new Response("ok"));
    expect((await ask(URL_, { tries: 3 })).status).toBe(200);
    expect(hiccup).toHaveLength(3);

    const down = says(new Response("", { status: 500 }));
    expect((await ask(URL_, {})).status).toBe(500);
    expect(down).toHaveLength(2);
  });

  it("tries again at once when a bank does not speak https, and only so often", async () => {
    const slip = broken("ERR_SSL_WRONG_VERSION_NUMBER");
    const passes = says(slip, slip, new Response("ok"));
    expect((await ask(URL_, { tries: 1 })).status).toBe(200);
    expect(passes).toHaveLength(3);
    const never = says(slip);
    await expect(ask(URL_, { tries: 1, slips: 40 })).rejects.toThrow();
    expect(never).toHaveLength(41);
  });

  it("never accepts a bad certificate, and does not ask twice", async () => {
    for (const code of ["CERT_HAS_EXPIRED", "DEPTH_ZERO_SELF_SIGNED_CERT", "ERR_TLS_CERT_ALTNAME_INVALID", "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "CERT_REVOKED"]) {
      const asked = says(broken(code));
      await expect(ask(URL_, {}), code).rejects.toBeInstanceOf(BadCertificate);
      expect(asked).toHaveLength(1);
    }
  });

  it("sends nothing about the caller", async () => {
    const asked = says(new Response("ok"));
    await ask(URL_, {});
    expect(Object.keys(asked[0].init.headers as object)).toEqual(["User-Agent"]);
    expect(asked[0].init.redirect).toBe("manual");
  });
});

describe("asking patiently", () => {
  const T = "https://transactioninfo.ethiotelecom.et/receipt/DLV0SAMPLE";

  it("a silent bank gets nine tries, and the first answer counts", async () => {
    const asked = says(slow(), slow(), new Response("ok"));
    expect(String((await askPatiently(T, {})).body)).toBe("ok");
    expect(asked).toHaveLength(3);
    const silent = says(slow());
    await expect(askPatiently(T, {})).rejects.toThrow("timed out");
    expect(silent).toHaveLength(9);
  });

  it("a slow answer still counts after a second try has started", async () => {
    let answer: (page: Response) => void;
    const asked = says(() => new Promise((done) => { answer = done; }), () => { answer(new Response("first")); return new Promise(() => {}); });
    expect(String((await askPatiently(T, {})).body)).toBe("first");
    expect(asked).toHaveLength(2);
    expect(asked[1].init.signal!.aborted).toBe(true);
  });

  it("a refused connection is final", async () => {
    const asked = says(broken("ECONNREFUSED"));
    await expect(askPatiently(T, {})).rejects.toThrow();
    expect(asked).toHaveLength(1);
  });
});

describe("the two banks with an expired certificate", () => {
  const HIJRA = "receipt.hijradigital.com", RAMMIS = "invoice.rammisbank.et", NOW = PIN_END - 1;
  const KEY = "MIICIjANBgkqhkiG9w0BAQEFAAOCAg8AMIICCgKCAgEAv+GMvB7nedSOi6a0aeFFBrJ2BfGk1kTI6dmcnPGBe4bEgHUPldbD/e5VbihzT9xWgrkMAvlF08jU1mZF1Y6KVRpiOfGuvvSE71ZpEtkuUqZ2y/cqQLl0ES+SZ5v1HOGNZ++HBMmCOfbkRnAWAQ+TDK4yubxGZL5jv0AdC1oTgDATgMMotsjs/J/L4cM3sf87+mzfXq1VpWl0HFyS8ORqTexDBY6A7b2/j0QGsEhRFno7TOAa8axZSnsFM6SXOyKKHWgU7gY5BuXl+Zz7nq3MezS6A4CX6oVdf6wExf7HAdLAxYECaMkltAqDRrwrQ44/Qp1YkcDkkccuQHQrMhQBKvzM9Y3kg5QrTuXcN7jYusJoFKaj4FkuPdW2G6EhdkkfhtYxDS252lc709KNX4knk56onRWwDszHtlVzz05lAIDpgQTcxeZoE8HtoaTpIVLfjE+vm5eiHu4pn0fCDGoubIat1EpeTYCSYPcy0pYaXNPXhIV//TifcyuetHEtD+BsLOwrwR/TO5BhSHpq5361ounzRhQH220VFKF4yo5npunRRvyMUvuo2l95JuYUlarXRm2A3W8+ur+kpX2GdSsgrmCKCDdRnddOzZOimhh6purNrImxofye3r3Hqy53P95uOT2D+a+FlZB4tnI29K3gGcaHKq+aZuzCsMvxJVR0UmcCAwEAAQ==";
  const publicKey = createPublicKey({ key: Buffer.from(KEY, "base64"), type: "spki", format: "der" });
  const socket = (authorizationError: string, authorized = false) => ({ authorized, authorizationError, getPeerX509Certificate: () => ({ publicKey }) }) as unknown as Parameters<typeof trusted>[1];

  it("are known by their exact key, until March 2027", () => {
    expect(trusted(HIJRA, socket("CERT_HAS_EXPIRED"), NOW)).toBe(true);
    expect(trusted(HIJRA, socket("CERT_HAS_EXPIRED"), PIN_END)).toBe(false);
    expect(new Date(PIN_END).toISOString()).toBe("2027-03-01T00:00:00.000Z");
  });

  it("and by nothing else", () => {
    for (const host of [RAMMIS, "hijradigital.com", "x.receipt.hijradigital.com", "transactioninfo.ethiotelecom.et", "toString"]) expect(trusted(host, socket("CERT_HAS_EXPIRED"), NOW), host).toBe(false);
    for (const error of ["DEPTH_ZERO_SELF_SIGNED_CERT", "ERR_TLS_CERT_ALTNAME_INVALID", "UNABLE_TO_VERIFY_LEAF_SIGNATURE", ""]) expect(trusted(HIJRA, socket(error), NOW), error).toBe(false);
    expect(trusted(RAMMIS, socket("", true), PIN_END + 1)).toBe(true); // renewed
  });

  it("no other file skips the certificate check", () => {
    const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((file) => /\.tsx?$/.test(file));
    expect(files.filter((file) => /rejectUnauthorized|TLS_REJECT/.test(readFileSync(`src/${file}`, "utf8")))).toEqual(["check/net/pins.ts"]);
  });
});

describe("who is calling", () => {
  const caller = (list: string) => callerOf(new Headers({ "x-forwarded-for": list, "x-real-ip": "6.6.6.6" }));

  it("is what the proxy saw, not what the caller wrote", () => {
    vi.stubEnv("VERCEL", "1");
    for (let i = 0; i < 9; i++) expect(caller(`9.9.9.${i}, 203.0.113.9`)).toBe("203.0.113.9");
  });

  it("is unknown without a proxy", () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("CHECK_TRUST_PROXY", "");
    expect(caller("1.2.3.4")).toBe("unknown");
  });

  it("is one home, however many addresses it has", () => {
    vi.stubEnv("CHECK_TRUST_PROXY", "1");
    const home = caller("2001:db8:1:2:beef:0:cafe:7");
    for (const same of ["2001:0db8:0001:0002::1", "[2001:db8:1:2::ffff]:443", "2001:db8:1:2::"]) expect(caller(same)).toBe(home);
    expect(caller("2001:db8:1:3::1")).not.toBe(home);
    expect(caller("198.51.100.24:40000")).toBe("198.51.100.24");
    expect(caller("::ffff:198.51.100.24")).toBe("198.51.100.24");
    for (const junk of ["", "x".repeat(10_000), "1.2.3.999", "<script>"]) expect(caller(junk)).toBe("unknown");
  });

  it("may ask so many times a minute", () => {
    const limiter = new RateLimiter(3, 2);
    expect([0, 0, 0, 1000, 19_999, 20_000, 20_000].map((at) => limiter.check("a", at))).toEqual([0, 0, 0, 19, 1, 0, 20]);
    expect([0, 0, 0, 0].map(() => limiter.check("a", 600_000))).toEqual([0, 0, 0, 20]); // a long rest saves up one minute, not ten
    for (const other of ["b", "c"]) expect(limiter.check(other, 600_000)).toBe(0);
    expect(limiter.check("a", 600_000)).toBe(0); // the list of callers stays short, so the oldest was forgotten
  });
});
