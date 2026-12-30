import type { MetadataRoute } from "next";
import { banks } from "@/lib/banks";
import { bankPageUpdated } from "@/lib/bank-page-content";
import { TRUST_PAGES } from "@/lib/trust-pages";

const BASE = "https://chek.shees.pro.et";

/** Indexable pages only: banks still in development are noindexed until they work. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...["/", "/banks", "/docs", "/endpoints", "/status"].map((path) => ({ url: `${BASE}${path}` })),
    ...banks.filter((b) => b.status === "live").map((b) => ({ url: `${BASE}/banks/${b.code}`, lastModified: new Date(bankPageUpdated(b)) })),
    ...TRUST_PAGES.map((p) => ({ url: `${BASE}${p.path}`, lastModified: new Date(p.updated) })),
  ];
}
