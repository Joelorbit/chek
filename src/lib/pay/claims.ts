/**
 * One receipt pays for one order.
 *
 * A real receipt stays real forever, so without a record of the ones already
 * used a customer can send the same receipt twice. chek has no database; the
 * record is one of:
 *
 *   CHEK_CLAIMS_DIR        a folder on a persistent disk (Docker volume). One
 *                          small file per receipt, created atomically.
 *   Upstash Redis (REST)   for serverless hosts with no disk.
 *   CHEK_CLAIMS=caller     nothing is recorded here. Your own database must
 *                          have a UNIQUE column for receiptId.
 *
 * With none of them set the payment endpoint refuses to work, rather than
 * accept receipts it cannot tell apart from used ones. Only hashes are stored.
 */
import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, open, readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { PayConfigError } from "./auth";

/** "new": recorded now. "same-order": this order already used it. "used": another order did. */
export type ClaimResult = "new" | "same-order" | "used";

export interface ClaimStore {
  readonly kind: "file" | "redis" | "caller";
  claim(receiptId: string, owner: string): Promise<ClaimResult>;
}

const sha = (v: string) => createHash("sha256").update(v, "utf8").digest("hex");

export class FileClaimStore implements ClaimStore {
  readonly kind = "file" as const;
  constructor(private readonly dir: string) {}

  async claim(receiptId: string, owner: string): Promise<ClaimResult> {
    const id = sha(receiptId);
    const folder = path.join(this.dir, id.slice(0, 2));
    await mkdir(folder, { recursive: true, mode: 0o700 });
    const target = path.join(folder, id);
    const temp = path.join(folder, `.${randomUUID()}.tmp`);
    // Write and flush the whole record first, then link() it into place.
    // link() fails if the name exists, so two requests can never both win and
    // a crash can never leave a half-written claim.
    const f = await open(temp, "wx", 0o600);
    try {
      await f.writeFile(sha(owner));
      await f.sync();
    } finally {
      await f.close();
    }
    try {
      await link(temp, target);
      const d = await open(folder, "r");
      try {
        await d.sync();
      } finally {
        await d.close();
      }
      return "new";
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      return (await readFile(target, "utf8")) === sha(owner) ? "same-order" : "used";
    } finally {
      await unlink(temp).catch(() => {});
    }
  }
}

export class RedisClaimStore implements ClaimStore {
  readonly kind = "redis" as const;
  constructor(
    private readonly url: string,
    private readonly token: string,
  ) {}

  private async command(cmd: string[]): Promise<unknown> {
    const resp = await fetch(this.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(cmd),
      signal: AbortSignal.timeout(5000),
      redirect: "error",
      cache: "no-store",
    });
    const body = (await resp.json()) as { result?: unknown; error?: unknown };
    if (!resp.ok || body.error !== undefined || !("result" in body)) throw new Error("Claim store error.");
    return body.result;
  }

  async claim(receiptId: string, owner: string): Promise<ClaimResult> {
    const key = `chek:claim:v1:${sha(receiptId)}`;
    const value = sha(owner);
    // No expiry: a receipt must stay used.
    if ((await this.command(["SET", key, value, "NX"])) === "OK") return "new";
    return (await this.command(["GET", key])) === value ? "same-order" : "used";
  }
}

/** The caller enforces uniqueness on receiptId. */
export const callerClaimStore: ClaimStore = { kind: "caller", claim: async () => "new" };

export function claimStoreFromEnv(env: Record<string, string | undefined> = process.env): ClaimStore {
  const mode = env.CHEK_CLAIMS?.trim();
  if (mode === "caller") return callerClaimStore;
  if (mode) throw new PayConfigError('CHEK_CLAIMS only accepts "caller".');
  const dir = env.CHEK_CLAIMS_DIR?.trim();
  if (dir) {
    if (!path.isAbsolute(dir)) throw new PayConfigError("CHEK_CLAIMS_DIR must be an absolute path.");
    return new FileClaimStore(dir);
  }
  const url = env.UPSTASH_REDIS_REST_URL?.trim();
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (url && token) {
    if (!url.startsWith("https://")) throw new PayConfigError("UPSTASH_REDIS_REST_URL must be https.");
    return new RedisClaimStore(url.replace(/\/+$/, ""), token);
  }
  throw new PayConfigError("No record of used receipts is configured. Set CHEK_CLAIMS_DIR, Upstash Redis, or CHEK_CLAIMS=caller.");
}
