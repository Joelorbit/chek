/**
 * chek - ESM wrapper that re-exports the CommonJS build.
 *
 * This file enables `import { Chek } from "@shees/chek"` in ES module
 * environments (Node.js ESM, bundlers with ESM output) while the
 * primary compiled build remains CommonJS (`index.js`).
 */

import cjs from "./index.js";

export const Chek = cjs.Chek;
export const ChekError = cjs.ChekError;
export const ChekAPIError = cjs.ChekAPIError;
export const ChekRateLimitError = cjs.ChekRateLimitError;
export const ChekPayloadTooLargeError = cjs.ChekPayloadTooLargeError;
export const ChekValidationError = cjs.ChekValidationError;
export const ChekNetworkError = cjs.ChekNetworkError;
export const ChekTimeoutError = cjs.ChekTimeoutError;
export const isVerified = cjs.isVerified;
export const parseRetryAfter = cjs.parseRetryAfter;
export const DEFAULT_TIMEOUT_MS = cjs.DEFAULT_TIMEOUT_MS;
export const MAX_RETRIES = cjs.MAX_RETRIES;
export const MAX_BATCH_SIZE = cjs.MAX_BATCH_SIZE;
export const RECOMMENDED_BATCH_CHUNK = cjs.RECOMMENDED_BATCH_CHUNK;
export const RECEIPT_DOWNLOAD_BANKS = cjs.RECEIPT_DOWNLOAD_BANKS;

export default cjs.default;
