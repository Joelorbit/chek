/** The visible FAQ on /docs. It drives both the rendered questions and the FAQPage JSON-LD. */
import { RATE_LIMITS } from "./rate-limit-config";

export interface ApiFaq {
  q: string;
  a: string;
}

const verifyPerMinute = RATE_LIMITS.verify.limit;
const batchPerMinute = RATE_LIMITS.batch.limit;
const parsePerMinute = RATE_LIMITS.parse.limit;
const ocrPerMinute = RATE_LIMITS.ocr.limit;

export const docsFaqs: ApiFaq[] = [
  {
    q: "Is verified: true enough to release an order?",
    a: "No. It means the bank has this receipt. It does not mean the money went to you, that the amount is right, or that the receipt was not used before. Call /api/v1/confirm from your server and release only on accepted: true.",
  },
  {
    q: "Do I need an API key for /api/verify?",
    a: "No. Only /api/v1/confirm needs a key. POST JSON with the bank id and the receipt link or reference; BOA, and older CBE receipts with only an FT reference, also need the account number.",
  },
  {
    q: "Is there a rate limit?",
    a: `Yes, per IP: /api/verify ${verifyPerMinute} per minute, /api/verify/batch ${batchPerMinute} per minute, /api/parse ${parsePerMinute} per minute and /api/ocr ${ocrPerMinute} per minute. Over the limit you get a 429 with a Retry-After header. Self-host for higher limits.`,
  },
  {
    q: "Does a 200 response mean the receipt is verified?",
    a: "No. Read the verified field. A 200 can still be unverified, such as a BOA QR code that BOA could not confirm (decodedOnly: true). Only verified: true means the bank's own record confirmed the receipt.",
  },
  {
    q: "What happens if one receipt in a batch fails?",
    a: "Each receipt is verified independently. If one fails (receipt not found, geo-blocked), the others still succeed. The results array keeps the request order, with a status for each receipt.",
  },
  {
    q: "Can /api/banks tell me which bank a reference belongs to?",
    a: "Not from that endpoint: it does not return reference formats. If you have the receipt link (from a QR code or a shared receipt), send it as the reference without a bank and chek detects the bank from the link.",
  },
  {
    q: "How often is the health check updated?",
    a: "Results are cached for 5 minutes, on the server and at the CDN, so polling more often than that returns the same snapshot. Concurrent calls share one probe of the bank endpoints.",
  },
];

/** FAQPage JSON-LD for one of the lists above. */
export function faqPageJsonLd(faqs: readonly ApiFaq[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}
