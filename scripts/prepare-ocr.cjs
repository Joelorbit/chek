#!/usr/bin/env node
"use strict";
// Puts everything the in-browser OCR needs under public/, so no page loads
// code from a CDN. The language data is checked against a pinned hash.
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

const PUBLIC = path.join(__dirname, "..", "public");
const MODULES = path.join(__dirname, "..", "node_modules");
const DATA_FILE = path.join(PUBLIC, "eng.traineddata.gz");
const DATA_URL = "https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng.traineddata.gz";
const DATA_SHA256 = "45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91";

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

async function main() {
  const out = path.join(PUBLIC, "ocr");
  fs.mkdirSync(out, { recursive: true });
  fs.copyFileSync(path.join(MODULES, "tesseract.js/dist/worker.min.js"), path.join(out, "worker.min.js"));
  const core = path.join(MODULES, "tesseract.js-core");
  for (const f of fs.readdirSync(core)) {
    if (/^tesseract-core.*-lstm\.wasm\.js$/.test(f)) fs.copyFileSync(path.join(core, f), path.join(out, f));
  }

  if (fs.existsSync(DATA_FILE) && sha256(fs.readFileSync(DATA_FILE)) === DATA_SHA256) return;
  const resp = await fetch(DATA_URL, { signal: AbortSignal.timeout(120_000) });
  if (!resp.ok) throw new Error(`OCR data download failed: HTTP ${resp.status}`);
  const buf = Buffer.from(await resp.arrayBuffer());
  if (sha256(buf) !== DATA_SHA256) throw new Error("OCR data does not match its pinned hash. Refusing to use it.");
  fs.writeFileSync(DATA_FILE, buf);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
