import type { NextConfig } from "next";

const headers = (policy: Record<string, string>) => Object.entries(policy).map(([key, value]) => ({ key, value }));

export default {
  agentRules: false,
  poweredByHeader: false,
  serverExternalPackages: ["tesseract.js"],
  // The picture reader starts its own thread, which the bundler cannot follow.
  outputFileTracingIncludes: {
    "/api/verify": [
      "./node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
      "./node_modules/{tesseract.js,wasm-feature-detect,regenerator-runtime,is-url,bmp-js,zlibjs,node-fetch,whatwg-url,tr46,webidl-conversions}/**/*.{js,cjs,mjs,json}",
      "./node_modules/tesseract.js-core/*.{js,json,wasm}",
    ],
  },
  headers: async () => [
    {
      source: "/:path*",
      headers: headers({
        "Strict-Transport-Security": "max-age=31536000",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "no-referrer",
        "Permissions-Policy": "camera=(self), microphone=(), geolocation=(), payment=()",
        "Cross-Origin-Opener-Policy": "same-origin",
      }),
    },
    // Pages get theirs from src/proxy.ts.
    { source: "/api/:path*", headers: headers({ "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'" }) },
    { source: "/ocr/:path*", headers: headers({ "Content-Security-Policy": "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' data: blob:" }) },
  ],
} satisfies NextConfig;
