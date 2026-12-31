import { afterEach, describe, expect, it, vi } from "vitest";
import { createCheck } from "../client/check";

afterEach(() => vi.unstubAllGlobals());

const q = { receipt: "R", order: { amount: 1, after: new Date(0), to: { name: "Shop", account: "251911000042" } } };
const yes = { paid: true, verified: true, problems: [], receiptId: "a:1" };
const reply = (body: unknown, status = 200) => {
  const f = vi.fn(async (..._: unknown[]) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", f);
  return f;
};

describe("the client", () => {
  it("says paid only for a complete yes", async () => {
    const check = createCheck({ url: "https://check.test" });
    reply(yes);
    expect((await check(q)).paid).toBe(true);
    for (const [body, status] of [[yes, 500], [{ ...yes, paid: "true" }, 200], [{ ...yes, verified: false }, 200], [{ ...yes, receiptId: "" }, 200], ["<html>", 200], ["null", 200]] as const) {
      reply(body, status);
      expect((await check(q)).paid).toBe(false);
    }
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    expect(await check(q)).toMatchObject({ paid: false, code: "unreachable" });
  });

  it("sends the key, the time with its zone, and a screenshot as base64", async () => {
    const f = reply(yes);
    await createCheck({ url: "https://check.test", key: "K" })({ image: new Uint8Array([1, 2, 3]), order: q.order });
    const [url, init] = f.mock.calls[0] as [URL, RequestInit];
    expect(String(url)).toBe("https://check.test/api/verify");
    expect(init).toMatchObject({ headers: { Authorization: "Bearer K" }, redirect: "error" }); // a redirect must not carry the key away
    expect(JSON.parse(String(init.body))).toEqual({ image: "AQID", order: { ...q.order, after: "1970-01-01T00:00:00.000Z" } });
  });

  it("refuses plain http except on this computer", () => {
    expect(() => createCheck({ url: "http://check.test" })).toThrow();
    expect(() => createCheck({ url: "http://localhost:3000" })).not.toThrow();
  });
});
