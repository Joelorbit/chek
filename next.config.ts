import type { NextConfig } from "next";
import manifest from "./src/lib/manifest/banks.json";
import { OG_ARMS } from "./src/lib/og/ab";
import { consolidatedRedirects } from "./src/lib/seo-redirects";

// The first merge: per-bank /verify pages ("verify-X-receipt-online",
// "check-X-payment-online") folded into /banks/[code] (their content is in
// src/lib/bank-page-content.ts). Live providers go to their own bank page,
// which carries the checker and the merged content. Providers still in
// development go to the /banks list: their individual pages are noindexed
// until live. Everything else that left /verify is in consolidatedRedirects.
const PARSER_ONLY_IDS = new Set(["cbe-new"]);
const mergedBankRedirects = (manifest as { id: string; status: string }[])
  .filter((b) => !PARSER_ONLY_IDS.has(b.id))
  .flatMap((b) => {
    const destination = b.status === "live" ? `/banks/${b.id}` : "/banks";
    return [
      // statusCode 301 rather than permanent: true (which Next sends as 308):
      // these are old indexed URLs, and 301 is the code crawlers and link
      // checkers expect for a page that moved for good.
      { source: `/verify/verify-${b.id}-receipt-online`, destination, statusCode: 301 as const },
      { source: `/verify/check-${b.id}-payment-online`, destination, statusCode: 301 as const },
    ];
  });


const dev = process.env.NODE_ENV !== "production";

// Pages are prerendered, so inline scripts (theme, JSON-LD, Next's own) cannot
// carry a per-request nonce: script-src needs 'unsafe-inline'. Everything else
// is limited to this origin, so an injected script would have nowhere to send
// what it reads. 'wasm-unsafe-eval' is for the in-browser OCR.
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' data: blob:${dev ? " ws:" : ""}`,
  "worker-src 'self' blob:",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CSP },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  // Receipt links carry references: never hand them to another site.
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Keep native/self-contained packages external so QR decoding and sharp work.
  serverExternalPackages: ["sharp", "jsqr"],
  async redirects() {
    return [...mergedBankRedirects, ...consolidatedRedirects];
  },
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  async rewrites() {
    // beforeFiles, so the live status wins over the bundled public/status.json.
    return {
      beforeFiles: [
        // Share-card variants of the home page (src/lib/og/ab.ts).
        ...OG_ARMS.map((v) => ({ source: "/", has: [{ type: "query" as const, key: "v", value: v }], destination: `/ab/${v}` })),
        { source: "/status.json", destination: "/api/status" },
        { source: "/status-history.json", destination: "/api/status/history" },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
