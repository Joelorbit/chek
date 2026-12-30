import { afterEach, describe, expect, it, vi } from "vitest";
import { access } from "@/chek/net/access";
import { askRelay } from "@/chek/relay";
import { getBank } from "@/chek/banks";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const KEY = "k".repeat(40), OTHER = "o".repeat(40);
let n = 0;
const ask = (auth?: string, ip = `10.0.0.${++n}`) => access(new Headers({ "x-real-ip": ip, ...(auth ? { authorization: auth } : {}) }));

describe("who may ask", () => {
  it("is open with no configuration, 30 a minute per address", () => {
    for (let i = 0; i < 30; i++) expect(ask(undefined, "1.1.1.1").ok).toBe(true);
    expect(ask(undefined, "1.1.1.1")).toMatchObject({ ok: false, status: 429 });
  });

  it("gives a key holder more, whatever address they use", () => {
    vi.stubEnv("CHEK_KEY", `${OTHER}, ${KEY}`);
    for (let i = 0; i < 100; i++) expect(ask(`Bearer ${KEY}`, "2.2.2.2").ok).toBe(true);
    expect(ask(`Bearer ${OTHER}`, "2.2.2.2").ok).toBe(true);
  });

  it("private means only keys", () => {
    vi.stubEnv("CHEK_KEY", KEY);
    vi.stubEnv("CHEK_PRIVATE", "1");
    expect(ask()).toMatchObject({ ok: false, status: 401 });
    expect(ask(`Bearer ${KEY}`).ok).toBe(true);
  });

  it("refuses wrong, short, malformed and unset keys", () => {
    expect(ask(`Bearer ${KEY}`)).toMatchObject({ status: 401 });
    vi.stubEnv("CHEK_KEY", "short,,");
    for (const auth of ["Bearer short", "Bearer ", "Bearer", `Basic ${KEY}`, `Bearer ${KEY}x`]) expect(ask(auth)).toMatchObject({ ok: false, status: 401 });
  });

  it("slows down guessing", () => {
    vi.stubEnv("CHEK_KEY", KEY);
    for (let i = 0; i < 30; i++) ask(`Bearer ${"x".repeat(40)}${i}`, "3.3.3.3");
    expect(ask("Bearer again", "3.3.3.3")).toMatchObject({ status: 429 });
  });

  it("the site sends the relay its key", async () => {
    vi.stubEnv("CHEK_RELAY_KEY", KEY);
    const f = vi.fn(async (..._: unknown[]) => new Response(JSON.stringify({ verified: false, code: "denied", error: "no" }), { status: 401 }));
    vi.stubGlobal("fetch", f);
    const r = await askRelay("https://relay.test/api/verify", getBank("telebirr")!, "ABCD1234EF", "https://x");
    expect((f.mock.calls[0][1] as RequestInit).headers).toMatchObject({ Authorization: `Bearer ${KEY}` });
    expect(r).toMatchObject({ ok: false, error: { kind: "ENDPOINT_ERROR" } });
  });
});
