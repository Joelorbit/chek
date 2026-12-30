/** Content of /about, /privacy and /contact. Limits and lifetimes come from the code they describe. */
import { coverageSentence } from "./bank-counts";
import { RATE_LIMITS } from "./rate-limit-config";
import { DEFAULT_TTL_MS } from "./receipt-cache";
import { HISTORY_LIMIT } from "./verify/history";

export const REPO_URL = "https://github.com/Joelorbit/chek";
export const NEW_ISSUE_URL = `${REPO_URL}/issues/new/choose`;

/** Plain text, or a link. Internal hrefs start with "/". */
export type Inline = string | { href: string; text: string };

export interface TrustSection {
  id: string;
  heading: string;
  paragraphs?: Inline[][];
  bullets?: Inline[][];
}

export interface TrustPage {
  path: "/about" | "/privacy" | "/contact";
  /** <title> (the layout appends " | chek"). */
  title: string;
  /** The H1. */
  heading: string;
  description: string;
  /** Last content change (YYYY-MM-DD): shown as "Updated", the sitemap lastmod and dateModified. */
  updated: string;
  intro: Inline[];
  sections: TrustSection[];
}

const perMinute = (l: { limit: number; windowMs: number }) => Math.round((l.limit * 60_000) / l.windowMs);
const CACHE_HOURS = Math.round(DEFAULT_TTL_MS / 3_600_000);

export const ABOUT: TrustPage = {
  path: "/about",
  title: "About chek",
  heading: "About chek",
  description: "What chek is, how it checks a receipt with the bank, and what a check does not tell you.",
  updated: "2026-12-30",
  intro: ["chek checks whether an Ethiopian bank or wallet receipt is real, by asking the bank's own receipt record."],
  sections: [
    {
      id: "how-it-works",
      heading: "How a check works",
      paragraphs: [
        [
          `Ethiopian banks and wallets publish each receipt at a public address on their own servers. chek works out which bank a receipt belongs to, fetches it from the bank, and shows the sender, receiver, amount and date it returns. That covers ${coverageSentence()}; see the `,
          { href: "/banks", text: "bank list" },
          " and ",
          { href: "/status", text: "endpoint status" },
          ".",
        ],
        ["A QR code, a screenshot, an SMS or pasted text is never enough on its own, because anyone can make one."],
      ],
    },
    {
      id: "what-it-does-not-say",
      heading: "What a green result does not say",
      paragraphs: [
        [
          "It says the bank has this receipt. It does not say the money came to you, that the amount is right, or that the receipt was not already used. Compare those yourself, or have your server call ",
          { href: "/docs#confirm", text: "the confirm API" },
          ", which checks them.",
        ],
      ],
    },
    {
      id: "source",
      heading: "Source and credit",
      paragraphs: [
        [
          "chek is built on cheki by 1RB (",
          { href: "https://github.com/1RB/cheki", text: "github.com/1RB/cheki" },
          "), used under the MIT license. It is not affiliated with any bank, wallet or payment company.",
        ],
      ],
    },
  ],
};

export const PRIVACY: TrustPage = {
  path: "/privacy",
  title: "Privacy",
  heading: "Privacy",
  description: "What chek processes when you check a receipt, and what it keeps.",
  updated: "2026-12-30",
  intro: ["chek has no accounts, no database, no analytics and no cookies."],
  sections: [
    {
      id: "receipt-checks",
      heading: "When you check a receipt",
      bullets: [
        ["What you send (a receipt link, a reference, account digits or a phone number when the bank needs them) is used to fetch that receipt from the bank. It is not written to a database or a file."],
        [`A receipt the bank confirmed is kept in the server's memory for up to ${CACHE_HOURS} hours, so checking it again does not ask the bank again. It includes names, amount and date. Failed checks are not kept, and a restart clears the memory.`],
        ["A screenshot is shrunk on your device first (which drops its location data) and sent to chek to look for a QR code. It is read in memory and discarded. If there is no QR code, the text is read in your browser."],
        ["Receipt text you paste, or a receipt page sent by the bookmarklet, is read and returned the same way. It is never marked verified."],
      ],
    },
    {
      id: "payments",
      heading: "Payments confirmed by a shop's server",
      paragraphs: [
        ["When a shop confirms a payment, chek remembers that the receipt was used, so it cannot be used twice. It stores a hash of the bank and reference and a hash of the order: no names, amounts or account numbers."],
      ],
    },
    {
      id: "on-your-device",
      heading: "What stays on your device",
      bullets: [
        [`Recent checks: the last ${HISTORY_LIMIT} receipts a bank confirmed on this device (bank, reference, amount and time, no names), in your browser's local storage. Clearing site data removes them.`],
        ["Your theme and language choice, in the same local storage."],
      ],
    },
    {
      id: "rate-limits",
      heading: "Rate limits and your IP address",
      paragraphs: [
        [
          `Requests are limited per IP address: ${perMinute(RATE_LIMITS.verify)} checks, ${perMinute(RATE_LIMITS.batch)} batches, ${perMinute(RATE_LIMITS.parse)} pasted receipts and ${perMinute(RATE_LIMITS.ocr)} screenshots a minute. To count them, the server holds your IP address and recent request times in memory for that minute. The hosting provider may keep its own access logs.`,
        ],
      ],
    },
  ],
};

export const CONTACT: TrustPage = {
  path: "/contact",
  title: "Contact",
  heading: "Contact",
  description: "How to report a problem with chek.",
  updated: "2026-12-30",
  intro: ["chek is not a bank and cannot reverse, refund or trace a payment. For that, contact your bank or wallet."],
  sections: [
    {
      id: "bugs",
      heading: "Bugs and questions",
      paragraphs: [["Open an issue on ", { href: NEW_ISSUE_URL, text: "GitHub" }, ". Issues are public: leave out real names, references and account numbers."]],
    },
    {
      id: "security",
      heading: "Security problems",
      paragraphs: [["Do not put the details in a public issue. Use ", { href: `${REPO_URL}/security/advisories/new`, text: "a private report on GitHub" }, "."]],
    },
  ],
};

export const TRUST_PAGES: readonly TrustPage[] = [ABOUT, PRIVACY, CONTACT];

/** Every string a reader sees on a trust page, for tests. */
export function trustPageText(p: TrustPage): string {
  const inl = (xs: Inline[]) => xs.map((x) => (typeof x === "string" ? x : x.text)).join("");
  return [
    p.title,
    p.heading,
    p.description,
    inl(p.intro),
    ...p.sections.flatMap((s) => [s.heading, ...(s.paragraphs ?? []).map(inl), ...(s.bullets ?? []).map(inl)]),
  ].join("\n");
}

/** Every link on a trust page. */
export function trustPageLinks(p: TrustPage): { href: string; text: string }[] {
  const all = [p.intro, ...p.sections.flatMap((s) => [...(s.paragraphs ?? []), ...(s.bullets ?? [])])];
  return all.flat().filter((x): x is { href: string; text: string } => typeof x !== "string");
}
