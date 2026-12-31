// The picture reader runs in the visitor's browser. This site serves all of it, so no page loads code from anywhere else.
import { cpSync, readdirSync } from "node:fs";

const modules = new URL("../node_modules/", import.meta.url);
const site = new URL("../public/ocr/", import.meta.url);

const engines = readdirSync(new URL("tesseract.js-core/", modules)).filter((name) => name.endsWith("-lstm.wasm.js"));

for (const file of [
  "tesseract.js/dist/worker.min.js",
  "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
  ...engines.map((name) => `tesseract.js-core/${name}`),
]) cpSync(new URL(file, modules), new URL(file.split("/").at(-1), site));
