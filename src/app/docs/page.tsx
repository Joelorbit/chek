import Link from "next/link";
import { Nav, Footer } from "@/components/Chrome";
import { CodeBlock } from "@/components/CodeBlock";
import { DocsSidebar } from "@/components/docs/DocsSidebar";
import { DocsTabs } from "@/components/docs/DocsTabs";
import { highlightCode } from "@/lib/highlight";
import { liveProviders } from "@/lib/bank-counts";
import { BouncyAccordion } from "@/components/motion/bouncy-accordion";
import { docsFaqs, faqPageJsonLd } from "@/lib/api-faq";
import { SAMPLE, SAMPLE_QUICKSTART_RESPONSE, SAMPLE_VERIFY_RESPONSE } from "@/lib/sample-receipt";

const sections = [
  { id: "overview", label: "Overview", group: "Getting Started" },
  { id: "quickstart", label: "Quick Start", group: "Getting Started" },
  { id: "confirm", label: "POST /api/v1/confirm", group: "Accept payments" },
  { id: "sdks", label: "Integration code", group: "Accept payments" },
  { id: "verify", label: "POST /api/verify", group: "Endpoints" },
  { id: "batch", label: "POST /api/verify/batch", group: "Endpoints" },
  { id: "banks", label: "GET /api/banks", group: "Endpoints" },
  { id: "health", label: "GET /api/health", group: "Endpoints" },
  { id: "receipt", label: "GET /api/receipt", group: "Endpoints" },
  { id: "errors", label: "Error Codes", group: "Reference" },
  { id: "bank-endpoints", label: "Bank endpoints", group: "Reference" },
  { id: "self-host", label: "Self-hosting", group: "Reference" },
  { id: "faq", label: "FAQ", group: "Reference" },
];

const CONFIRM_REQUEST = {
  bank: "cbe",
  reference: "https://mbreciept.cbe.com.et/fHCxExampleRcpt01",
  orderId: "order-1001",
  amount: 1250.5,
  paidAfter: "2026-12-30T09:00:00+03:00",
  receivers: [{ name: "YOUR ACCOUNT NAME", account: "1000000006171" }],
};

const CONFIRM_RESPONSE = {
  success: true,
  accepted: false,
  reasons: ["amount_mismatch"],
  receiptId: "cbe:FT26SAMPLE01",
  alreadyConfirmed: false,
  receiverMatch: "masked-account-and-name",
  paidAt: { from: "2026-12-30T06:05:00.000Z", to: "2026-12-30T06:05:59.999Z", precision: "minute" },
  orderId: "order-1001",
  claims: "file",
  receipt: "{ ...the same fields as /api/verify }",
};

const confirmParams = [
  { name: "bank, reference, qrData, accountNumber, phoneNumber", type: "string", required: "As for /api/verify", desc: "What the customer sent." },
  { name: "orderId", type: "string", required: "Yes", desc: "Your order. The same order can be retried safely; a second order with the same receipt is refused. 1 to 128 characters, no spaces." },
  { name: "amount", type: "number", required: "Yes", desc: "ETB, from your own order record. Must equal the receipt to the cent. Never take it from the customer." },
  { name: "paidAfter", type: "string", required: "Yes", desc: "ISO 8601 time with an offset. Use the time the order was created. Banks that print no time are compared by day." },
  { name: "receivers", type: "array", required: "Yes", desc: "1 to 10 of { name, account }: your accounts, with the name exactly as the bank prints it and the full number. A masked receipt needs both the visible digits and the name to match." },
];

const confirmReasons = [
  ["not_verified", "The bank's own record did not confirm the receipt."],
  ["amount_mismatch / currency_mismatch", "Not exactly the amount you asked for, in ETB."],
  ["receiver_mismatch / receiver_not_shown", "Paid to someone else, or the bank did not print enough to tell."],
  ["paid_too_early / date_in_future / date_unreadable", "Not paid after the order was created, or the date cannot be read safely."],
  ["status_not_final", "Pending, or a status chek does not know."],
  ["already_used", "Another order already used this receipt."],
  ["suspicious_note", "The payer's note imitates a receipt field."],
  ["no_bank_reference", "The bank printed no reference, so reuse could not be detected."],
  ["beta_bank", "The reader for this bank is in beta. Turn it on with CHEK_CONFIRM_BETA_BANKS after testing it with your own receipts."],
];

const sdkExamples = [
  {
    lang: "TypeScript",
    shikiLang: "typescript",
    code: `// On your server only: the key must never reach a browser or an app.
export async function isOrderPaid(order: Order, customerReceipt: string) {
  const res = await fetch("https://chek.shees.pro.et/api/v1/confirm", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: \`Bearer \${process.env.CHEK_API_KEY}\`,
    },
    body: JSON.stringify({
      reference: customerReceipt,            // link, or add bank + reference
      orderId: order.id,
      amount: order.total,                   // from your database
      paidAfter: order.createdAt.toISOString(),
      receivers: [{ name: "YOUR ACCOUNT NAME", account: "1000000006171" }],
    }),
    signal: AbortSignal.timeout(65_000),
  });
  const body = await res.json();
  // Only this. Not res.ok, not success, not verified.
  return body.accepted === true;
}`,
  },
  {
    lang: "cURL",
    shikiLang: "bash",
    code: `curl -X POST https://chek.shees.pro.et/api/v1/confirm \\
  -H "Authorization: Bearer $CHEK_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '${JSON.stringify(CONFIRM_REQUEST)}'`,
  },
  {
    lang: "CLI",
    shikiLang: "bash",
    code: `# From a clone of the repository
npm run cli -- info
npm run cli -- verify cbe https://mbreciept.cbe.com.et/fHCxExampleRcpt01
npm run cli -- verify cbe FT26SAMPLE01 -a 1000000006171   # older FT receipt
npm run cli -- health`,
  },
];

/** Batch response: only verified: true counts as verified; errors carry the status a single verify would return. */
const BATCH_RESPONSE_EXAMPLE = {
  success: true,
  results: [
    { success: true, verified: true, bank: "Commercial Bank of Ethiopia", bankCode: "cbe", reference: SAMPLE.reference, amount: SAMPLE.amount, currency: SAMPLE.currency, sourceUrl: "https://mbreciept.cbe.com.et/fHCxExampleRcpt01", durationMs: 7782, cached: false },
    { success: false, error: "[Telebirr] Receipt not found. Check the reference number.", status: 422 },
  ],
  cached: 0,
  total: 2,
  verified: 1,
  failed: 1,
};

const verifyParams = [
  { name: "bank", type: "string", required: "Yes (unless URL)", desc: `Bank id (the id field from GET /api/banks). Live: ${liveProviders.map((b) => b.id).join(", ")}` },
  { name: "reference", type: "string", required: "Yes (unless qrData)", desc: "Receipt link, Receipt ID or transaction reference, in the bank's current format (e.g. a CBE mbreciept.cbe.com.et link, a Dashen FT Ref, a Telebirr transaction number, a ZamZam receipt.zamzambank.com.et link, a Siinqee receipts.siinqeebank.com:871 link, a Wegagen share link). A bare ZamZam receipt id needs bank \"zamzam\"; a typed Siinqee reference needs bank \"siinqee\". Not case-sensitive for CBE FT references, BOA, Telebirr, M-Pesa, Dashen and CBE Birr: the server uppercases them and drops spaces and dashes typed inside. CBE Receipt IDs, share-link tokens and Siinqee references (they can hold a lowercase letter) are used exactly as sent" },
  { name: "accountNumber", type: "string", required: "BOA (typed reference); older CBE FT receipts", desc: "BOA: the last 5 digits of the account on the receipt, not needed when you send a BOA slip link that ends with them. Last 8 digits only for an older CBE receipt that shows just an FT reference (legacy format); a CBE Receipt ID or link needs none" },
  { name: "qrData", type: "string", required: "BOA, Telebirr, CBE Birr, Bunna or Wegagen QR", desc: "Raw QR payload: a BOA inter-bank receipt QR (bank \"boa\"), the Payment QR Code on a Telebirr receipt (bank \"telebirr\" or empty), whose transaction number is checked exactly like a typed one, or the QR on a CBE Birr receipt (bank \"cbebirr\" or empty), a cbepay1.cbe.com.et receipt link whose receipt number and payer phone are used, so no phoneNumber is needed. A Bunna Bank receipt QR (online.bunnabanksc.com/#/receipt-v2/{token}) is read the same way as its receipt link. A Wegagen Bank receipt QR is prose with its share link inside; chek reads the share id after ?id= and ignores the rest. A QR alone is never proof of payment." },
  { name: "phoneNumber", type: "string", required: "CBE Birr", desc: "Payer phone number: 09XXXXXXXX, 07XXXXXXXX or 251XXXXXXXXX (sent to CBE Birr as 251XXXXXXXXX)" },
];

const batchParams = [
  { name: "receipts", type: "array", required: "Yes", desc: "Array of receipt objects (same fields as verify). Max 20." },
];

const errorCodes = [
  { code: "400", name: "Bad Request", desc: "Missing required fields or malformed reference number" },
  { code: "401", name: "Unauthorized", desc: "/api/v1/confirm: missing or wrong API key" },
  { code: "404", name: "Not Found", desc: "Bank not supported: unknown id, or still in development" },
  { code: "422", name: "Unprocessable", desc: "Receipt not found at the bank, or the bank's response failed verification (no amount, wrong reference, failed or pending status). Includes checkedUrl, the bank page chek asked, when there is one." },
  { code: "413", name: "Payload Too Large", desc: "Request body is over the limit (16 KB verify, 64 KB batch, 256 KB parse, 10 MB ocr)" },
  { code: "429", name: "Too Many Requests", desc: "Per-IP rate limit reached. Wait the number of seconds in the Retry-After header, then retry." },
  { code: "502", name: "Bad Gateway", desc: "Bank endpoint is unreachable, geo-blocked, or timed out. Geo-blocked banks, and eBirr transactioninfo.ebirr.com links (Ethiopian networks only, never fetched), include a fallbackUrl to open in a browser." },
  { code: "503", name: "Unavailable", desc: "/api/v1/confirm: not configured, or used receipts could not be recorded. Nothing was confirmed." },
  { code: "500", name: "Server Error", desc: "Internal server error. Check /api/health for endpoint status." },
];

const responseFields = [
  { name: "success", type: "boolean", desc: "Whether the request succeeded (not whether the receipt is real)" },
  { name: "verified", type: "boolean", desc: "Whether the receipt was found and matches the bank's records. It does not mean the payment is yours: see /api/v1/confirm." },
  { name: "decodedOnly", type: "boolean", desc: "BOA QR only: decoded from the QR but the bank could not be reached. Always paired with verified: false. Not proof of payment." },
  { name: "parsed", type: "boolean", desc: "/api/parse only: read from content you supplied, never checked with the bank. Always paired with verified: false." },
  { name: "bank", type: "string", desc: "Full bank name" },
  { name: "bankCode", type: "string", desc: "Bank id (e.g. cbe)" },
  { name: "cached", type: "boolean", desc: "Served from chek's receipt cache (verified receipts only). durationMs is absent when true." },
  { name: "reference", type: "string", desc: "Transaction reference number" },
  { name: "senderName", type: "string", desc: "Name of the account that sent the payment" },
  { name: "senderAccount", type: "string", desc: "Masked sender account number" },
  { name: "receiverName", type: "string", desc: "Name of the account that received the payment" },
  { name: "receiverAccount", type: "string", desc: "Masked receiver account number" },
  { name: "amount", type: "number", desc: "Transfer amount in ETB" },
  { name: "currency", type: "string", desc: "Currency code (always ETB for domestic)" },
  { name: "date", type: "string", desc: "Transaction date and time" },
  { name: "sourceUrl", type: "string", desc: "The bank endpoint URL chek fetched the data from" },
  { name: "durationMs", type: "number", desc: "Time spent fetching from the bank endpoint, in milliseconds" },
];

function SectionTitle({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2
      id={id}
      style={{
        fontSize: "22px",
        fontWeight: 800,
        color: "var(--ink)",
        marginTop: "48px",
        marginBottom: "16px",
        letterSpacing: "-0.01em",
        scrollMarginTop: "80px",
        display: "flex",
        alignItems: "center",
        gap: "10px",
      }}
    >
      {children}
    </h2>
  );
}

/** An h3 under an endpoint section. */
function SubTitle({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h3 id={id} style={{ fontSize: "16px", fontWeight: 700, color: "var(--ink)", marginTop: "24px", marginBottom: "8px", scrollMarginTop: "80px" }}>
      {children}
    </h3>
  );
}

const prose = { fontSize: "15px", color: "var(--ink-2)", lineHeight: 1.6, marginBottom: "16px", maxWidth: "60ch" } as const;
const proseList = { ...prose, paddingLeft: "20px" } as const;

function MethodBadge({ method }: { method: string }) {
  return (
    <span
      style={{
        padding: "4px 12px",
        borderRadius: "6px",
        fontSize: "12px",
        fontWeight: 700,
        fontFamily: "var(--mono)",
        background: method === "GET" ? "var(--green-light)" : "color-mix(in srgb, var(--ink) 8%, var(--surface))",
        color: method === "GET" ? "var(--green-dark)" : "var(--ink-2)",
        flexShrink: 0,
      }}
    >
      {method}
    </span>
  );
}

function EndpointHeader({
  method,
  path,
  desc,
}: {
  method: string;
  path: string;
  desc: string;
}) {
  return (
    <div style={{ marginBottom: "16px" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "10px",
          marginBottom: "8px",
          flexWrap: "wrap",
        }}
      >
        <MethodBadge method={method} />
        <code
          style={{
            fontSize: "16px",
            fontFamily: "var(--mono)",
            color: "var(--ink)",
            overflowWrap: "anywhere",
            minWidth: 0,
            fontWeight: 600,
          }}
        >
          {path}
        </code>
      </div>
      <p
        style={{
          color: "var(--ink-2)",
          fontSize: "14px",
          marginBottom: "16px",
          lineHeight: 1.5,
          maxWidth: "60ch",
        }}
      >
        {desc}
      </p>
    </div>
  );
}

function ParamTable({
  params,
}: {
  params: { name: string; type: string; required: string; desc: string }[];
}) {
  return (
    <div className="table-wrap" style={{ marginBottom: "20px" }}>
      <table>
        <thead>
          <tr style={{ borderBottom: "2px solid var(--border)" }}>
            <th style={{ textAlign: "left", padding: "10px 14px", fontWeight: 700, fontSize: "12px", color: "var(--ink)", textTransform: "uppercase", letterSpacing: "0.04em" }}>Parameter</th>
            <th style={{ textAlign: "left", padding: "10px 14px", fontWeight: 700, fontSize: "12px", color: "var(--ink)", textTransform: "uppercase", letterSpacing: "0.04em" }}>Type</th>
            <th style={{ textAlign: "left", padding: "10px 14px", fontWeight: 700, fontSize: "12px", color: "var(--ink)", textTransform: "uppercase", letterSpacing: "0.04em" }}>Required</th>
            <th style={{ textAlign: "left", padding: "10px 14px", fontWeight: 700, fontSize: "12px", color: "var(--ink)", textTransform: "uppercase", letterSpacing: "0.04em" }}>Description</th>
          </tr>
        </thead>
        <tbody>
          {params.map((p, i) => (
            <tr
              key={p.name}
              style={{
                borderBottom: "1px solid var(--border)",
                background: i % 2 === 0 ? "transparent" : "var(--surface-alt)",
              }}
            >
              <td style={{ padding: "10px 14px", fontFamily: "var(--mono)", fontSize: "13px", fontWeight: 600, color: "var(--green-dark)" }}>{p.name}</td>
              <td style={{ padding: "10px 14px", fontFamily: "var(--mono)", fontSize: "13px", color: "var(--ink-2)" }}>{p.type}</td>
              <td style={{ padding: "10px 14px", fontSize: "13px", color: "var(--ink-2)" }}>{p.required}</td>
              <td style={{ padding: "10px 14px", fontSize: "13px", color: "var(--ink-2)" }}>{p.desc}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function DocsPage() {
  // Pre-highlight all SDK examples with Shiki
  const highlightedSdks = await Promise.all(
    sdkExamples.map((ex) => highlightCode(ex.code, ex.shikiLang))
  );

  // Pre-highlight all standalone code blocks
  const baseUrlHtml = await highlightCode("https://chek.shees.pro.et", "plaintext");
  const confirmReqHtml = await highlightCode(JSON.stringify(CONFIRM_REQUEST, null, 2), "json");
  const confirmRespHtml = await highlightCode(JSON.stringify(CONFIRM_RESPONSE, null, 2), "json");
  const verifyReqHtml = await highlightCode(
    JSON.stringify(
      {
        bank: "cbe",
        reference: "https://mbreciept.cbe.com.et/fHCxExampleRcpt01",
      },
      null,
      2
    ),
    "json"
  );
  const verifyLegacyReqHtml = await highlightCode(
    JSON.stringify({ bank: "cbe", reference: SAMPLE.reference, accountNumber: SAMPLE.accountNumber }, null, 2),
    "json"
  );
  const verifyQrReqHtml = await highlightCode(
    JSON.stringify({ bank: "boa", qrData: "KPHO0k4YlK/5s6..." }, null, 2),
    "json"
  );
  const verifyRespHtml = await highlightCode(
    JSON.stringify(
      SAMPLE_VERIFY_RESPONSE,
      null,
      2
    ),
    "json"
  );
  const batchReqHtml = await highlightCode(
    JSON.stringify(
      {
        receipts: [
          { bank: "cbe", reference: "https://mbreciept.cbe.com.et/fHCxExampleRcpt01" },
          { bank: "telebirr", reference: "DET0SAMPLE" },
        ],
      },
      null,
      2
    ),
    "json"
  );
  const batchRespHtml = await highlightCode(
    JSON.stringify(BATCH_RESPONSE_EXAMPLE, null, 2),
    "json"
  );
  const banksRespHtml = await highlightCode(
    JSON.stringify(
      {
        banks: [
          {
            id: "cbe",
            name: "Commercial Bank of Ethiopia",
            swift: "CBETETAA",
            type: "bank",
            status: "live",
            requiresAccount: false,
            accountDigits: 8,
            endpoint: "https://mbreciept.cbe.com.et/api/receipt/{ref}",
            color: "#502878",
            initials: "CBE",
            formats: [
              { id: "cbe-receipt-id", status: "current", label: "Receipt ID or mbreciept.cbe.com.et link", inputs: ["receiptId"], responseType: "json", supported: true, confidence: "verified" },
              { id: "cbe-ft-pdf", status: "legacy", label: "FT reference + last 8 digits of the receiving account", inputs: ["reference", "account"], accountDigits: 8, responseType: "pdf", supported: true, confidence: "inferred" },
            ],
          },
          {
            id: "telebirr",
            name: "Telebirr",
            type: "mobile",
            status: "live",
            requiresAccount: false,
            endpoint: "https://transactioninfo.ethiotelecom.et/receipt/{ref}",
            color: "#00A0DC",
            initials: "TB",
          },
        ],
      },
      null,
      2
    ),
    "json"
  );
  const healthRespHtml = await highlightCode(
    JSON.stringify(
      {
        status: "degraded",
        checkedAt: "2026-10-11T09:00:00.000Z",
        statusGeneratedAt: "2026-10-11T08:17:00Z",
        banks: [
          { id: "cbe", name: "Commercial Bank of Ethiopia", status: "reachable", latencyMs: 340, attempts: 1, state: "live" },
          { id: "siinqee", name: "Siinqee Bank", status: "unreachable", latencyMs: 1712, attempts: 3, state: "degraded", errorCode: "ECONNRESET" },
          { id: "telebirr", name: "Telebirr", status: "geo-blocked", latencyMs: 5004, attempts: 1, state: "not-checked", errorCode: "ETIMEDOUT" },
          { id: "nib", name: "Nib International Bank", status: "in-development", latencyMs: 0, attempts: 0, state: "in-development" },
        ],
        cached: false,
      },
      null,
      2
    ),
    "json"
  );
  const errorRespHtml = await highlightCode(
    JSON.stringify(
      {
        success: false,
        error: "[Commercial Bank of Ethiopia] Receipt not found. Check the reference number.",
      },
      null,
      2
    ),
    "json"
  );
  const dockerHtml = await highlightCode(
    `git clone https://github.com/Joelorbit/chek.git
cd chek
docker compose up -d

# API at http://localhost:3000/api/verify
# Self-hosting on an Ethiopian IP bypasses geo-blocks`,
    "bash"
  );
  const quickstartHtml = await highlightCode(
    `curl -X POST https://chek.shees.pro.et/api/verify \\
  -H "Content-Type: application/json" \\
  -d '{"bank":"cbe","reference":"https://mbreciept.cbe.com.et/fHCxExampleRcpt01"}'`,
    "bash"
  );
  const quickstartRespHtml = await highlightCode(
    JSON.stringify(
      SAMPLE_QUICKSTART_RESPONSE,
      null,
      2
    ),
    "json"
  );

  const sdkTabs = sdkExamples.map((ex, i) => ({
    lang: ex.lang,
    highlightedHtml: highlightedSdks[i],
    rawCode: ex.code,
  }));

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: "https://chek.shees.pro.et/" },
      { "@type": "ListItem", position: 2, name: "API Docs", item: "https://chek.shees.pro.et/docs" },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      <Nav />
      <div style={{ minHeight: "100vh" }}>
        <div
          className="container"
          style={{ paddingTop: "40px", paddingBottom: "48px" }}
        >
          {/* Breadcrumb */}
          <nav
            aria-label="Breadcrumb"
            style={{
              fontSize: "13px",
              color: "var(--ink-3)",
              marginBottom: "20px",
            }}
          >
            <Link href="/" style={{ color: "var(--ink-3)" }}>
              Home
            </Link>
            <span style={{ margin: "0 6px" }}>/</span>
            <span style={{ color: "var(--ink)" }}>API Docs</span>
          </nav>

          <div
            className="docs-layout"
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr)",
              gap: "32px",
            }}
          >
            {/* Sidebar nav */}
            <aside className="docs-sidebar">
              <DocsSidebar sections={sections} />
            </aside>

            {/* Main content */}
            <main className="docs-main" style={{ minWidth: 0 }}>
              <h1
                style={{
                  fontSize: "clamp(28px, 5vw, 36px)",
                  fontWeight: 800,
                  letterSpacing: "-0.03em",
                  marginBottom: "8px",
                }}
              >
                API Documentation
              </h1>
              <p
                style={{
                  color: "var(--ink-2)",
                  fontSize: "16px",
                  marginBottom: "8px",
                }}
              >
                Check a receipt with the bank, and check it against your order.
              </p>
              {/* Overview */}
              <SectionTitle id="overview">Overview</SectionTitle>
              <p
                style={{
                  fontSize: "15px",
                  color: "var(--ink-2)",
                  lineHeight: 1.6,
                  marginBottom: "16px",
                  maxWidth: "60ch",
                }}
              >
                The chek API verifies Ethiopian bank and mobile money receipts by
                fetching public bank endpoints. The /api/verify routes need no key and only
                answer whether a receipt is real; to accept a payment use /api/v1/confirm, which
                needs a key. Requests are rate limited per IP: verify 30 per minute, batch
                5 per minute, parse and ocr 20 per minute each, counted per server
                instance. Over the limit you get a 429 with a Retry-After header. To look a receipt up, POST to{" "}
                <code
                  style={{
                    fontFamily: "var(--mono)",
                    fontSize: "13px",
                    background: "var(--surface-alt)",
                    padding: "1px 5px",
                    borderRadius: "4px",
                    color: "var(--green-dark)",
                  }}
                >
                  /api/verify
                </code>{" "}
                with a bank code and reference number.
              </p>
              <p
                style={{
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "var(--ink-3)",
                  marginBottom: "8px",
                }}
              >
                Base URL
              </p>
              <CodeBlock
                code="https://chek.shees.pro.et"
                highlightedHtml={baseUrlHtml}
                langLabel="url"
              />

              {/* Quick Start */}
              <SectionTitle id="quickstart">Quick Start</SectionTitle>
              <p
                style={{
                  fontSize: "15px",
                  color: "var(--ink-2)",
                  lineHeight: 1.6,
                  marginBottom: "16px",
                }}
              >
                Verify a CBE receipt with one cURL call:
              </p>
              <CodeBlock
                code={`curl -X POST https://chek.shees.pro.et/api/verify \\
  -H "Content-Type: application/json" \\
  -d '{"bank":"cbe","reference":"https://mbreciept.cbe.com.et/fHCxExampleRcpt01"}'`}
                highlightedHtml={quickstartHtml}
                langLabel="bash"
              />
              <p
                style={{
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "var(--ink-3)",
                  marginBottom: "8px",
                }}
              >
                Response
              </p>
              <CodeBlock
                code={JSON.stringify(
                  SAMPLE_QUICKSTART_RESPONSE,
                  null,
                  2
                )}
                highlightedHtml={quickstartRespHtml}
                langLabel="json"
              />

              {/* POST /api/v1/confirm */}
              <SectionTitle id="confirm">POST /api/v1/confirm: accept a payment</SectionTitle>
              <p style={prose}>
                <strong>Use this, not /api/verify, before you release goods or money.</strong> /api/verify only says a receipt is real. A real
                receipt can be for another shop, for less money, from last month, or already used for another order.
              </p>
              <EndpointHeader
                method="POST"
                path="/api/v1/confirm"
                desc="Asks the bank live, then checks the receipt against your order. Needs Authorization: Bearer with a key from npm run keygen. For servers only: it sends no CORS headers. 120 requests a minute per key."
              />
              <ParamTable params={confirmParams} />
              <CodeBlock code={JSON.stringify(CONFIRM_REQUEST, null, 2)} highlightedHtml={confirmReqHtml} langLabel="json" />
              <p style={prose}>
                Deliver only when <code>accepted</code> is <code>true</code>. Anything else, including a timeout or an error, means not paid yet.
                When <code>retryable</code> is true the bank or chek could not answer; try the same order again.
              </p>
              <CodeBlock code={JSON.stringify(CONFIRM_RESPONSE, null, 2)} highlightedHtml={confirmRespHtml} langLabel="json" />
              <SubTitle id="confirm-reasons">Why a payment is refused</SubTitle>
              <ul style={proseList}>
                {confirmReasons.map(([code, text]) => (
                  <li key={code}><code>{code}</code>: {text}</li>
                ))}
              </ul>
              <SubTitle id="confirm-reuse">Used receipts</SubTitle>
              <p style={prose}>
                chek remembers used receipts as hashes in <code>CHEK_CLAIMS_DIR</code> or Upstash Redis. Keep that folder on a persistent disk and
                back it up: if it is lost, old receipts could be used again within your paidAfter window. Also store <code>receiptId</code> on
                your order with a UNIQUE constraint. A transfer between two banks can have one receipt at each bank with different references, so
                expect payments from only one of the two for the same account.
              </p>

              {/* Integration code */}
              <SectionTitle id="sdks">Integration code</SectionTitle>
              <p style={prose}>
                A typed client is in the repository under sdks/typescript. It is not published to npm: copy the folder into your project, or use the
                request below.
              </p>
              <DocsTabs tabs={sdkTabs} />

              {/* POST /api/verify */}
              <SectionTitle id="verify">POST /api/verify: receipt verification API</SectionTitle>
              <EndpointHeader
                method="POST"
                path="/api/verify"
                desc="Verify a single receipt. Send the bank code and the receipt link or reference in the bank's current format (a CBE mbreciept link needs no account number). BOA, and older CBE receipts with only an FT reference, also need the account number. For BOA inter-bank transfers, send the QR payload in qrData instead. A Telebirr receipt QR also goes in qrData: chek reads the transaction number out of it and checks that number with Telebirr. A Wegagen receipt QR goes in qrData too: chek reads the share id after ?id= out of it."
              />
              <p
                style={{
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "var(--ink-3)",
                  marginBottom: "8px",
                }}
              >
                Parameters
              </p>
              <ParamTable params={verifyParams} />
              <p
                style={{
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "var(--ink-3)",
                  marginBottom: "8px",
                }}
              >
                Request body (CBE, current format: receipt link or Receipt ID)
              </p>
              <CodeBlock
                code={JSON.stringify(
                  {
                    bank: "cbe",
                    reference: "https://mbreciept.cbe.com.et/fHCxExampleRcpt01",
                  },
                  null,
                  2
                )}
                highlightedHtml={verifyReqHtml}
                langLabel="json"
              />
              <details style={{ margin: "8px 0 16px", fontSize: "14px", color: "var(--ink-2)" }}>
                <summary style={{ cursor: "pointer", fontWeight: 600 }}>Older receipt? (legacy formats)</summary>
                <p style={{ margin: "8px 0" }}>
                  A CBE receipt that shows only an FT reference uses the legacy format: send the FT reference and the receiving account (chek uses the last 8 digits). CBE&apos;s older receipt host is often unreachable, so prefer the receipt link when you have it. Old Dashen Super App links still work: chek reads the FT Ref from them. Each bank&apos;s formats, current first, are in <code>GET /api/banks</code> and on the <a href="/endpoints">endpoint reference</a>.
                </p>
                <CodeBlock
                  code={JSON.stringify({ bank: "cbe", reference: SAMPLE.reference, accountNumber: SAMPLE.accountNumber }, null, 2)}
                  highlightedHtml={verifyLegacyReqHtml}
                  langLabel="json"
                />
              </details>
              <p
                style={{
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "var(--ink-3)",
                  marginBottom: "8px",
                }}
              >
                Request body (BOA QR code)
              </p>
              <CodeBlock
                code={JSON.stringify(
                  { bank: "boa", qrData: "KPHO0k4YlK/5s6..." },
                  null,
                  2
                )}
                highlightedHtml={verifyQrReqHtml}
                langLabel="json"
              />
              <p
                style={{
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "var(--ink-3)",
                  marginBottom: "8px",
                }}
              >
                Response (200)
              </p>
              <CodeBlock
                code={JSON.stringify(
                  SAMPLE_VERIFY_RESPONSE,
                  null,
                  2
                )}
                highlightedHtml={verifyRespHtml}
                langLabel="json"
              />
              <details
                style={{
                  marginBottom: "20px",
                  padding: "12px 16px",
                  border: "1px solid var(--border)",
                  borderRadius: "8px",
                  background: "var(--surface)",
                }}
              >
                <summary
                  style={{
                    fontWeight: 600,
                    fontSize: "14px",
                    cursor: "pointer",
                    color: "var(--ink)",
                  }}
                >
                  Response fields
                </summary>
                <div style={{ marginTop: "12px" }}>
                  <ParamTable
                    params={responseFields.map((f) => ({
                      name: f.name,
                      type: f.type,
                      required: "",
                      desc: f.desc,
                    }))}
                  />
                </div>
              </details>

              {/* POST /api/verify/batch */}
              <SectionTitle id="batch">POST /api/verify/batch: batch receipt verification</SectionTitle>
              <EndpointHeader
                method="POST"
                path="/api/verify/batch"
                desc="Verify up to 20 receipts per call (5 at a time). Send an array of receipt objects with the same fields as the single verify endpoint."
              />
              <p
                style={{
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "var(--ink-3)",
                  marginBottom: "8px",
                }}
              >
                Parameters
              </p>
              <ParamTable params={batchParams} />
              <CodeBlock
                code={JSON.stringify(
                  {
                    receipts: [
                      { bank: "cbe", reference: "https://mbreciept.cbe.com.et/fHCxExampleRcpt01" },
                      { bank: "telebirr", reference: "DET0SAMPLE" },
                    ],
                  },
                  null,
                  2
                )}
                highlightedHtml={batchReqHtml}
                langLabel="json"
              />
              <p
                style={{
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "var(--ink-3)",
                  marginBottom: "8px",
                }}
              >
                Response (200). verified counts only verified: true items; failed is everything else, including decoded-only QR results.
              </p>
              <CodeBlock
                code={JSON.stringify(BATCH_RESPONSE_EXAMPLE, null, 2)}
                highlightedHtml={batchRespHtml}
                langLabel="json"
              />
              <SubTitle id="batch-use-cases">When to use batch verification</SubTitle>
              <ul style={proseList}>
                <li>End-of-day reconciliation: check every incoming transfer of the day in a few calls.</li>
                <li>Online orders: check the pending payment receipts before you ship.</li>
                <li>Delivery: check the cash-on-delivery transfers collected on a route.</li>
              </ul>

              {/* GET /api/banks */}
              <SectionTitle id="banks">GET /api/banks: list supported banks</SectionTitle>
              <EndpointHeader
                method="GET"
                path="/api/banks"
                desc="List all supported banks with metadata: id (the value to send as bank), name, type (bank, mobile or wallet), status, endpoint, and whether an account (accountDigits) or phone (requiresPhone) is needed. requiresPhone, swift and accountDigits are omitted when not set."
              />
              <p
                style={{
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "var(--ink-3)",
                  marginBottom: "8px",
                }}
              >
                Response (200)
              </p>
              <CodeBlock
                code={JSON.stringify(
                  {
                    banks: [
                      {
                        id: "cbe",
                        name: "Commercial Bank of Ethiopia",
                        swift: "CBETETAA",
                        type: "bank",
                        status: "live",
                        requiresAccount: false,
                        accountDigits: 8,
                        endpoint: "https://mbreciept.cbe.com.et/api/receipt/{ref}",
                        color: "#502878",
                        initials: "CBE",
                        formats: [
                          { id: "cbe-receipt-id", status: "current", label: "Receipt ID or mbreciept.cbe.com.et link", inputs: ["receiptId"], responseType: "json", supported: true, confidence: "verified" },
                          { id: "cbe-ft-pdf", status: "legacy", label: "FT reference + last 8 digits of the receiving account", inputs: ["reference", "account"], accountDigits: 8, responseType: "pdf", supported: true, confidence: "inferred" },
                        ],
                      },
                      {
                        id: "telebirr",
                        name: "Telebirr",
                        type: "mobile",
                        status: "live",
                        requiresAccount: false,
                        endpoint: "https://transactioninfo.ethiotelecom.et/receipt/{ref}",
                        color: "#00A0DC",
                        initials: "TB",
                      },
                    ],
                  },
                  null,
                  2
                )}
                highlightedHtml={banksRespHtml}
                langLabel="json"
              />
              <SubTitle id="bank-picker">Building a bank picker</SubTitle>
              <p style={prose}>
                Show the banks with status live, and use requiresAccount, accountDigits and requiresPhone to decide which extra field to ask for. Only live banks can be verified; the others answer 404 from /api/verify. With a receipt link instead of a reference you can skip the picker: send the link as the reference and chek detects the bank.
              </p>

              {/* GET /api/health */}
              <SectionTitle id="health">GET /api/health: bank endpoint health check</SectionTitle>
              <EndpointHeader
                method="GET"
                path="/api/health"
                desc="Check if each bank endpoint is reachable, the same way the check behind /status does: up to 3 attempts per bank with the health check's fake reference. Per bank: status (reachable, unreachable, unexpected-response, geo-blocked, no-parser, in-development), latency, attempts, errorCode on a failure (ECONNRESET, ETIMEDOUT, HTTP_503, SHAPE_CHANGED; a code, never a message), and state: the /status state (live, degraded after 1 failed run, down after 2, not-checked, in-development) with this probe applied. The envelope status is ok or degraded. Results are cached for up to 5 minutes (cached: true), so this never hammers the banks."
              />
              <p
                style={{
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "var(--ink-3)",
                  marginBottom: "8px",
                }}
              >
                Response (200)
              </p>
              <CodeBlock
                code={JSON.stringify(
                  {
                    status: "degraded",
                    checkedAt: "2026-10-11T09:00:00.000Z",
                    statusGeneratedAt: "2026-10-11T08:17:00Z",
                    banks: [
                      { id: "cbe", name: "Commercial Bank of Ethiopia", status: "reachable", latencyMs: 340, attempts: 1, state: "live" },
                      { id: "siinqee", name: "Siinqee Bank", status: "unreachable", latencyMs: 1712, attempts: 3, state: "degraded", errorCode: "ECONNRESET" },
                      { id: "telebirr", name: "Telebirr", status: "geo-blocked", latencyMs: 5004, attempts: 1, state: "not-checked", errorCode: "ETIMEDOUT" },
                      { id: "nib", name: "Nib International Bank", status: "in-development", latencyMs: 0, attempts: 0, state: "in-development" },
                    ],
                    cached: false,
                  },
                  null,
                  2
                )}
                highlightedHtml={healthRespHtml}
                langLabel="json"
              />
              <SubTitle id="health-patterns">Using the health check</SubTitle>
              <ul style={proseList}>
                <li>Before a batch, skip the banks that are unreachable right now.</li>
                <li>Prefer state over status for alerts: one failed probe is degraded, often a blip; down means two failed runs in a row.</li>
                <li>Show bank status on your dashboard, refreshed at most every 5 minutes.</li>
                <li>Fall back to a manual check when a bank is geo-blocked from your server.</li>
              </ul>

              {/* GET /api/receipt */}
              <SectionTitle id="receipt">GET /api/receipt</SectionTitle>
              <EndpointHeader
                method="GET"
                path="/api/receipt?bank=cbe&reference={Receipt ID}"
                desc="Open the bank's own copy of a receipt. Supported: cbe, dashen, zemen, zamzam. CBE Receipt ID, Dashen FT Ref and ZamZam receipt id (current formats, HTML at the bank): a 302 redirect to the bank's own receipt page, so bank HTML is never served from chek. Older CBE FT reference (legacy, add account with at least the last 8 digits) and Zemen: the bank's PDF, returned only if it is a PDF (application/pdf, attachment). Reference and account are validated like /api/verify. Errors are JSON with 400, 404 or 502, and the verify rate limit (429) applies."
              />

              {/* Errors */}
              <SectionTitle id="errors">Error Codes</SectionTitle>
              <CodeBlock
                code={JSON.stringify(
                  {
                    success: false,
                    error: "[Commercial Bank of Ethiopia] Receipt not found. Check the reference number.",
                  },
                  null,
                  2
                )}
                highlightedHtml={errorRespHtml}
                langLabel="json"
              />
              <div
                className="table-wrap"
                style={{ marginBottom: "20px" }}
              >
                <table>
                  <thead>
                    <tr style={{ borderBottom: "2px solid var(--border)" }}>
                      <th style={{ textAlign: "left", padding: "10px 14px", fontWeight: 700, fontSize: "12px", color: "var(--ink)", textTransform: "uppercase", letterSpacing: "0.04em" }}>Status</th>
                      <th style={{ textAlign: "left", padding: "10px 14px", fontWeight: 700, fontSize: "12px", color: "var(--ink)", textTransform: "uppercase", letterSpacing: "0.04em" }}>Name</th>
                      <th style={{ textAlign: "left", padding: "10px 14px", fontWeight: 700, fontSize: "12px", color: "var(--ink)", textTransform: "uppercase", letterSpacing: "0.04em" }}>Description</th>
                    </tr>
                  </thead>
                  <tbody>
                    {errorCodes.map((e, i) => (
                      <tr
                        key={e.code}
                        style={{
                          borderBottom: "1px solid var(--border)",
                          background: i % 2 === 0 ? "transparent" : "var(--surface-alt)",
                        }}
                      >
                        <td style={{ padding: "10px 14px", fontFamily: "var(--mono)", fontSize: "13px", fontWeight: 700, color: e.code.startsWith("4") ? "var(--amber-text)" : "var(--red-text)" }}>{e.code}</td>
                        <td style={{ padding: "10px 14px", fontSize: "13px", fontWeight: 600, color: "var(--ink)" }}>{e.name}</td>
                        <td style={{ padding: "10px 14px", fontSize: "13px", color: "var(--ink-2)" }}>{e.desc}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Bank endpoints */}
              <SectionTitle id="bank-endpoints">Bank endpoints</SectionTitle>
              <p style={{ fontSize: "15px", color: "var(--ink-2)", lineHeight: 1.7, marginBottom: "12px" }}>
                The <Link href="/endpoints" style={{ color: "var(--green-dark)", fontWeight: 600 }}>endpoint reference</Link> lists every bank receipt URL chek reads, with placeholders, unknown-reference error shapes and a dated changelog. It is generated from the manifest. Live health checks are on the <Link href="/status" style={{ color: "var(--green-dark)", fontWeight: 600 }}>status page</Link>.
              </p>

              {/* Self-hosting */}
              <SectionTitle id="self-host">Self-hosting with Docker</SectionTitle>
              <CodeBlock
                code={`git clone https://github.com/Joelorbit/chek.git
cd chek
docker compose up -d

# API at http://localhost:3000/api/verify
# Self-hosting on an Ethiopian IP bypasses geo-blocks`}
                highlightedHtml={dockerHtml}
                langLabel="bash"
              />

              {/* FAQ: the FAQPage JSON-LD is built from the same list */}
              <SectionTitle id="faq">API questions</SectionTitle>
              <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqPageJsonLd(docsFaqs)) }} />
              <BouncyAccordion items={docsFaqs.map((f, i) => ({ id: `faq-${i}`, title: f.q, description: f.a }))} />

              {/* Footer links */}
              <div
                style={{
                  marginTop: "40px",
                  display: "flex",
                  gap: "12px",
                  flexWrap: "wrap",
                }}
              >
                <a
                  href="https://github.com/Joelorbit/chek"
                  target="_blank"
                  rel="noopener"
                  style={{
                    padding: "12px 24px",
                    borderRadius: "8px",
                    border: "1px solid var(--border)",
                    color: "var(--ink)",
                    fontSize: "14px",
                    fontWeight: 600,
                    background: "var(--surface)",
                  }}
                >
                  GitHub repo
                </a>
              </div>
            </main>
          </div>
        </div>
      </div>
      <Footer />
    </>
  );
}
