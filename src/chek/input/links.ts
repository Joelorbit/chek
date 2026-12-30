/** URL detector - parses receipt URLs and detects the bank + reference. */
import { EBIRR_HOST, EBIRR_TENANTS } from "./check";

export interface DetectedReceipt {
  bank: string;
  reference: string;
  accountNumber?: string;
  phoneNumber?: string;
  /**
   * Set for a receipt link that only opens on Ethiopian networks and that chek's server cannot check
   * at all (eBirr's transactioninfo.ebirr.com).
   */
  localOnlyUrl?: string;
}

/** Siinqee Bank's receipt host (port 871 on the links seen). */
export const SIINQEE_LINK_HOST = "receipts.siinqeebank.com";
const SIINQEE_LINK_PORTS = new Set(["", "871"]);

/**
 * eBirr's transaction-info host. It is not in public DNS (dns.google answered NXDOMAIN on 2026-11-10):
 * its links only open on Ethiopian networks.
 */
export const EBIRR_LOCAL_HOST = "transactioninfo.ebirr.com";

/**
 * eBirr tenants on transactioninfo.ebirr.com ("{tenant}-Ebirr" in the path) and the bank chek reports
 * them under.
 */
const EBIRR_LOCAL_TENANTS: Record<string, string> = {
  kaafimf: "ebirr",
  nib: "ebirr",
  wegagen: "ebirr",
  ahadu: "ebirr",
  coopay: "ebirr",
  siinqee: "siinqee",
};

/** The receipt number in a transactioninfo.ebirr.com link: digits (12 on the link seen). */
const EBIRR_LOCAL_ID_RE = /^\d{6,20}$/;

/**
 * Read a transactioninfo.ebirr.com/{tenant}-Ebirr/receipt/{digits} link into its bank, a
 * "{tenant}-Ebirr/{digits}" reference and the link rebuilt on the fixed host.
 */
export function parseEbirrLocalLink(url: URL): DetectedReceipt | null {
  if (url.hostname.toLowerCase() !== EBIRR_LOCAL_HOST || url.port) return null;
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length !== 3 || parts[1].toLowerCase() !== "receipt") return null;
  const m = /^([a-z]+)-ebirr$/i.exec(parts[0]);
  if (!m) return null;
  const tenant = m[1].toLowerCase();
  if (!Object.hasOwn(EBIRR_LOCAL_TENANTS, tenant)) return null;
  const id = parts[2];
  if (!EBIRR_LOCAL_ID_RE.test(id)) return null;
  return {
    bank: EBIRR_LOCAL_TENANTS[tenant],
    reference: `${tenant}-Ebirr/${id}`,
    localOnlyUrl: `https://${EBIRR_LOCAL_HOST}/${tenant}-Ebirr/receipt/${id}`,
  };
}

/** Host of Bunna Bank's receipt page, receipt QR link and receipt JSON service. */
export const BUNNA_HOST = "online.bunnabanksc.com";

/**
 * The token in a Bunna receipt link's fragment: "#/{token}", "#/receipt/{token}" or
 * "#/receipt-v2/{token}", with the remaining segments joined by "/" the way Bunna's app joins them.
 */
export function bunnaTokenFromHash(hash: string): string | null {
  const route = hash.replace(/^#/, "").split("?")[0];
  const parts = route.split("/").filter(Boolean);
  if (parts.length === 0) return null;
  const first = parts[0].toLowerCase();
  if (first === "receipt" || first === "receipt-v2") parts.shift();
  else if (first === "feedback") return null;
  return parts.length > 0 ? parts.join("/") : null;
}

/** Where a recognised eBirr tenant's link is routed: tenant to bank id. Membership is not decided here. */
const EBIRR_ROUTING: Record<string, string> = {
  siinqee: "siinqee",
  nib: "nib",
  // Wegagen's own share links (transinfo.wegagenbanksc.com.et) are handled below and go to the live
  // "wegagen" parser; an eBirr *white-label* link under receipt.ebirr.com/wegagen/... stays on the
  // shared "ebirr" parser, like the manifest's banks.ts detectBank rule for `wegagen/` prefixes.
  wegagen: "ebirr",
  ahadu: "ahadu",
  kaafimf: "kaafi",
  // Cooperative Bank of Oromia (COOPay-Ebirr). Not Siinqee Bank, which grew
  // out of the OCSSCO microfinance institution.
  coopay: "ebirr",
};

/**
 * Exact host match: the host itself or a subdomain of it, never a substring.
 * `includes("ethiotelecom.et")` used to accept `transactioninfo.ethiotelecom.et.evil.example`.
 */
function hostIs(host: string, ...allowed: string[]): boolean {
  return allowed.some((h) => host === h || host.endsWith("." + h));
}

/** A BOA FT transaction reference: "FT" + 10 letters or digits (FT26999ABCD1). */
const BOA_FT_REF = /^FT[A-Z0-9]{10}$/i;
/** A BOA slip id: an FT reference followed by the 5-digit account suffix. */
const BOA_SLIP_ID = /^(FT[A-Z0-9]{10})(\d{5})$/i;

/**
 * Split a BOA slip id ({reference}{last 5 digits of an account}) into its parts. BOA's slip links
 * (`/slip/?trx=`) and its API (`getDetails/?id=`) use the same id, e.g.
 */
export function splitBoaSlipId(value: string): { reference: string; accountNumber: string } | null {
  const m = value.trim().match(BOA_SLIP_ID);
  if (!m) return null;
  return { reference: m[1].toUpperCase(), accountNumber: m[2] };
}

export function detectBankFromUrl(input: string): DetectedReceipt | null {
  try {
    const trimmed = input.trim();
    // Only real http(s):// links. "http:/x", "http:evil.com" and "//x" are not.
    if (!isUrl(trimmed) || trimmed.includes("\\")) return null;
    const url = new URL(trimmed);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password) return null;
    const host = url.hostname.toLowerCase();

    // CBE share links: https://mbreciept.cbe.com.et/{receiptId} (current, read from
    // mbreciept.cbe.com.et/api/receipt/{receiptId}).
    if (hostIs(host, "mbreciept.cbe.com.et", "mb.cbe.com.et")) {
      const parts = url.pathname.split("/").filter(Boolean);
      const last = parts[parts.length - 1];
      // An API path with no token after it ("/api/receipt/") is not a receipt.
      if (last && !/^(?:api|receipt|transaction-detail)$/i.test(last)) {
        const dashed = last.match(/^(FT[A-Z0-9]{8,12})-(\d{8})$/i);
        if (dashed) return { bank: "cbe", reference: dashed[1].toUpperCase(), accountNumber: dashed[2] };
        return { bank: "cbe", reference: last };
      }
    }

    // CBE legacy: https://apps.cbe.com.et:100/?id=FT26SAMPLE0100006171
    if (hostIs(host, "apps.cbe.com.et")) {
      const id = url.searchParams.get("id");
      // "ft…" too: the reference is uppercased later (input/case.ts).
      if (id && /^FT/i.test(id)) {
        // id = FT reference + last 8 digits of account
        const accountSuffix = id.slice(-8);
        const ref = id.slice(0, -8);
        if (ref.length > 2) {
          return { bank: "cbe", reference: ref, accountNumber: accountSuffix };
        }
      }
    }

    // Telebirr: https://transactioninfo.ethiotelecom.et/receipt/{REFERENCE}
    if (hostIs(host, "transactioninfo.ethiotelecom.et")) {
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts.length > 0) {
        return { bank: "telebirr", reference: parts[parts.length - 1] };
      }
    }

    // BOA: https://cs.bankofabyssinia.com/slip/?trx={REFERENCE}{SUFFIX}
    //      https://cs.bankofabyssinia.com/api/onlineSlip/getDetails/?id={REFERENCE}{SUFFIX}
    // Both carry the same lookup id; see splitBoaSlipId.
    if (hostIs(host, "bankofabyssinia.com")) {
      const trx = url.searchParams.get("trx")?.trim();
      const id = url.searchParams.get("id")?.trim();
      if (trx) {
        const split = splitBoaSlipId(trx);
        // A bare reference (no suffix) is passed through as before.
        return split ? { bank: "boa", ...split } : { bank: "boa", reference: trx };
      }
      if (id) {
        const split = splitBoaSlipId(id);
        if (split) return { bank: "boa", ...split };
        // A bare FT reference: there is no suffix to take.
        if (BOA_FT_REF.test(id)) return { bank: "boa", reference: id.toUpperCase() };
        // Other reference shapes: the API id is always {reference}{last 5
        // digits}, so take the trailing 5 digits when they are digits.
        const legacy = id.match(/^(.+)(\d{5})$/);
        if (legacy) return { bank: "boa", reference: legacy[1], accountNumber: legacy[2] };
        return { bank: "boa", reference: id };
      }
    }

    // Dashen: https://api.dashensuperapp.com/receipts/Within-Dashen-Transfer-{REF}.pdf
    // https://receipt.dashensuperapp.com/receipt/{REFERENCE} (legacy)
    // https://receipts.dashenbanksc.com/receipt/{FT_REF} (current) Only the reference is taken; the
    // verifier rebuilds the URL on the manifest host, so the pasted host is never fetched.
    if (hostIs(host, "dashensuperapp.com", "dashenbanksc.com")) {
      const parts = url.pathname.split("/").filter(Boolean);
      const last = parts[parts.length - 1] || "";
      // PDF filename: Within-Dashen-Transfer-{REF}.pdf
      const pdfMatch = last.match(/Within-Dashen-Transfer-(.+?)\.pdf$/i);
      if (pdfMatch) return { bank: "dashen", reference: pdfMatch[1] };
      if (last) return { bank: "dashen", reference: last };
    }

    // Awash: https://awashpay.awashbank.com:8225/-{REFERENCE}
    if (hostIs(host, "awashbank.com")) {
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts.length > 0) {
        const ref = parts[parts.length - 1].replace(/^-/, "").replace(/[.,;:!?]+$/, "");
        return { bank: "awash", reference: ref };
      }
    }

    // Zemen: https://share.zemenbank.com/ft/{TOKEN}/pdf (also the receipt QR).
    // TOKEN = last 8 digits of the payer's account + the 16-character
    // reference. The whole token is the lookup key (format zemen-share-pdf).
    if (hostIs(host, "zemenbank.com")) {
      const parts = url.pathname.split("/").filter(Boolean);
      const token = parts.length >= 2 ? parts[1] : parts[0];
      if (token) return { bank: "zemen", reference: token };
    }

    // M-Pesa: https://m-pesabusiness.safaricom.et/api/receipt/getReceipt?trxNo={REFERENCE}
    if (hostIs(host, "safaricom.et")) {
      const trx = url.searchParams.get("trxNo");
      if (trx) return { bank: "mpesa", reference: trx };
    }

    // CBE Birr: https://cbepay1.cbe.com.et/aureceipt?TID={REFERENCE}&PH={PAYER_PHONE}
    if (hostIs(host, "cbepay1.cbe.com.et", "cbepay2.cbe.com.et")) {
      const tid = url.searchParams.get("TID");
      if (tid) {
        const phone = url.searchParams.get("PH");
        return { bank: "cbebirr", reference: tid, ...(phone ? { phoneNumber: phone } : {}) };
      }
    }

    // eBirr white-label: https://receipt.ebirr.com/{tenant}/{token} The tenant names the issuing bank.
    if (host === EBIRR_HOST) {
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts.length === 2) {
        const tenant = parts[0].toLowerCase();
        if (!EBIRR_TENANTS.has(tenant)) return null;
        const bank = EBIRR_ROUTING[tenant];
        // A tenant with no routing entry is not routable, never a guess.
        if (!bank) return null;
        // Keep tenant/token: the eBirr parsers rebuild the URL from it.
        return { bank, reference: `${tenant}/${parts[1]}` };
      }
    }

    // ZamZam: https://receipt.zamzambank.com.et/receipt/{id} Exactly that host (no subdomains, no
    // other ZamZam host).
    if (host === "receipt.zamzambank.com.et") {
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts.length === 2 && parts[0].toLowerCase() === "receipt" && parts[1]) {
        return { bank: "zamzam", reference: parts[1] };
      }
    }

    // Bunna: https://online.bunnabanksc.com/receipt/#/{token} (shared link)
    // https://online.bunnabanksc.com/#/receipt-v2/{token} (receipt QR) The token is in the fragment.
    if (host === BUNNA_HOST) {
      const path = url.pathname.replace(/\/+$/, "").toLowerCase();
      if (path === "" || path === "/receipt") {
        const token = bunnaTokenFromHash(url.hash);
        if (token) return { bank: "bunna", reference: token };
      }
    }

    // Wegagen: https://transinfo.wegagenbanksc.com.et:8183/?id={SHARE_ID} The share id is 24 letters
    // and digits (the printed 16-character Reference No plus three more fields) and is the only lookup
    // key; the printed reference alone never answers.
    if (host === "transinfo.wegagenbanksc.com.et") {
      const id = url.searchParams.get("id")?.trim();
      if (id && /^[A-Za-z0-9]{24}$/.test(id)) return { bank: "wegagen", reference: id.toUpperCase() };
    }

    // Siinqee Bank: https://receipts.siinqeebank.com:871/generate/{REFERENCE} Exactly that host, on
    // port 871 (or none).
    if (host === SIINQEE_LINK_HOST && SIINQEE_LINK_PORTS.has(url.port)) {
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts.length === 2 && parts[0].toLowerCase() === "generate" && parts[1]) {
        // A link copied out of an SMS can carry the sentence's full stop.
        return { bank: "siinqee", reference: parts[1].replace(/[.,;:!?]+$/, "") };
      }
    }

    // Hijra: https://receipt.hijradigital.com/pdf?refNo={REFNO} Rammis:
    // https://invoice.rammisbank.et/pdf?refNo={REFNO} The link in the receipt QR.
    if (host === "receipt.hijradigital.com" || host === "invoice.rammisbank.et") {
      const refNo = url.searchParams.get("refNo")?.trim();
      if (url.pathname.replace(/\/+$/, "").toLowerCase() === "/pdf" && refNo && /^\d{1,12}$/.test(refNo)) {
        return { bank: host === "receipt.hijradigital.com" ? "hijra" : "rammis", reference: refNo };
      }
    }

    // Abay: https://abaymobile.com.et/info/{TOKEN} and the same token under
    // /download-pdf/, /download-png/ and /vat/. Only the token is taken.
    if (host === "abaymobile.com.et") {
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts.length === 2 && /^(?:info|download-pdf|download-png|vat)$/i.test(parts[0]) && /^[A-Za-z0-9]{27}$/.test(parts[1])) {
        return { bank: "abay", reference: parts[1].toUpperCase() };
      }
    }

    // Amhara: https://receipt.amharabank.com.et/?trx={FT ref} (the receipt
    // page) and the same ?trx= link on transaction.amharabank.com.et. Only
    // the FT reference is taken; the parser rebuilds the URL on its fixed host.
    if (host === "receipt.amharabank.com.et" || host === "transaction.amharabank.com.et") {
      const trx = url.searchParams.get("trx")?.trim().toUpperCase();
      if (url.pathname === "/" && trx && /^FT\d{5}[A-Z0-9]{5}$/.test(trx)) {
        return { bank: "amhara", reference: trx };
      }
    }

    // eBirr transaction info: https://transactioninfo.ebirr.com/{tenant}-Ebirr/receipt/{digits}
    if (host === EBIRR_LOCAL_HOST) return parseEbirrLocalLink(url);

    return null;
  } catch {
    return null;
  }
}

/**
 * Check if a string is an http(s):// URL (exactly two slashes after the scheme).
 */
export function isUrl(input: string): boolean {
  return /^https?:\/\/[^/\\]/i.test(input.trim());
}

/**
 * True for anything that carries a scheme or URL syntax, including the tricks WHATWG URL parsing
 * quietly repairs.
 */
export function looksLikeUrl(input: string): boolean {
  const t = input.trim();
  return /^[a-z][a-z0-9+.-]*:/i.test(t) || t.startsWith("//") || t.includes("\\");
}
