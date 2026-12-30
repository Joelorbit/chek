import { NextResponse } from "next/server";
import { loadStatus } from "@/lib/status/source";

/**
 * The current status model: what https://chek.shees.pro.et/status.json serves (a
 * beforeFiles rewrite in next.config.ts, so it wins over the bundled
 * public/status.json). Read through src/lib/status/source.ts.
 */
export const revalidate = 300;

export async function GET() {
  const { status, source } = await loadStatus();
  return NextResponse.json(status, {
    headers: {
      "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
      "x-chek-status-source": source,
    },
  });
}
