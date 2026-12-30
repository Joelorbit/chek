import { check, type CheckInput } from "@/chek";
import { access } from "@/chek/net/access";
import { readJson } from "@/chek/net/read-body";
import { RELAY_HEADER } from "@/chek/relay";

export const maxDuration = 60;

const MAX_BODY = 16 * 1024;
const noStore = { "Cache-Control": "no-store" };
const refuse = (status: number, code: string, error: string, headers = {}) =>
  Response.json({ verified: false, paid: false, code, error }, { status, headers: { ...noStore, ...headers } });

export async function POST(req: Request) {
  const who = access(req.headers);
  if (!who.ok) return refuse(who.status, who.status === 429 ? "tooMany" : "denied", who.message, who.wait ? { "Retry-After": String(who.wait) } : {});

  const body = await readJson(req, MAX_BODY);
  if (!body) return refuse(400, "input", 'Send JSON like {"receipt": "https://..."}, 16 KB at most.');

  const result = await check(body as CheckInput, req.headers.has(RELAY_HEADER) ? null : undefined);
  return Response.json(result.body, { status: result.status, headers: noStore });
}
