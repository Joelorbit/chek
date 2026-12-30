import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";

// Pages are prerendered, so inline scripts cannot carry a nonce. Everything
// else stays on this origin: an injected script has nowhere to send what it reads.
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  `connect-src 'self' data: blob:${dev ? " ws:" : ""}`,
  "worker-src 'self' blob:",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

export default {
  poweredByHeader: false,
  serverExternalPackages: ["tesseract.js"],
  // The picture reader starts its own thread, which the bundler cannot follow.
  outputFileTracingIncludes: {
    "/api/verify": [
      "./public/eng.traineddata.gz",
      "./node_modules/{tesseract.js,wasm-feature-detect,regenerator-runtime,is-url,bmp-js,zlibjs,node-fetch,whatwg-url,tr46,webidl-conversions}/**/*.{js,cjs,mjs,json}",
      "./node_modules/tesseract.js-core/*.{js,json,wasm}",
    ],
  },
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: CSP },
        { key: "Strict-Transport-Security", value: "max-age=31536000" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      ],
    },
  ],
} satisfies NextConfig;
