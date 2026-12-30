/**
 * Static search index for the ⌘K palette: titles and one-line descriptions
 * only. Built once at build time, fetched by the palette the first time it
 * opens, so the bank manifest does not ship in the site-wide client bundle.
 */
import { NextResponse } from "next/server";
import { banks } from "@/lib/banks";

export const dynamic = "force-static";

type SearchItem = { id: string; label: string; description?: string; href: string; group: string };

const PAGES: SearchItem[] = [
  { id: "page-verify", href: "/", label: "Check a receipt", group: "Pages" },
  { id: "page-banks", href: "/banks", label: "All banks", group: "Pages" },
  { id: "page-docs", href: "/docs", label: "API documentation", group: "Pages" },
  { id: "page-endpoints", href: "/endpoints", label: "Bank endpoint reference", group: "Pages" },
  { id: "page-status", href: "/status", label: "Bank status", group: "Pages" },
];

export function GET() {
  const items: SearchItem[] = [
    ...PAGES,
    ...banks.map((b) => ({
      id: `bank-${b.code}`,
      label: b.name,
      description: b.status === "live" ? "Live" : "In development",
      href: `/banks/${b.code}`,
      group: "Banks",
    })),
  ];
  return NextResponse.json(items, { headers: { "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400" } });
}
