import { check, type Reply } from "@/check";
import { turnAway, turnAwayPicture } from "@/check/net/access";
import { readJson } from "@/check/net/read-body";
import { RELAY_HEADER } from "@/check/relay";
import { CODES, refuse } from "@/check/types";

export const maxDuration = 60;

/** Room for a screenshot. Vercel stops at 4.5 MB. */
const MAX_BODY = 4 * 1024 * 1024;

const reply = (answer: Reply) =>
  Response.json(answer, {
    status: answer.verified ? 200 : CODES[answer.code],
    headers: { "Cache-Control": "no-store", ...(!answer.verified && answer.wait && { "Retry-After": String(answer.wait) }) },
  });

export async function POST(req: Request) {
  const denied = turnAway(req.headers);
  if (denied) return reply(denied);
  const question = await readJson(req, MAX_BODY);
  if (!question) return reply(refuse("input", 'Send JSON like {"receipt": "https://..."}, 4 MB at most.'));
  const tooMany = question.image ? turnAwayPicture(req.headers) : null;
  if (tooMany) return reply(tooMany);

  try {
    return reply(await check(question, req.headers.has(RELAY_HEADER) ? null : undefined));
  } catch (error) {
    console.error("A check crashed:", error);
    return reply(refuse("internal", "Something went wrong here. Try again."));
  }
}
