/**
 * /about, /privacy and /contact (src/lib/trust-pages.ts): every claim is held
 * to the code it describes, and the maintainer is only ever "Ray (@1RB)".
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { ABOUT, CONTACT, PRIVACY, TRUST_PAGES, trustPageLinks, trustPageText } from "@/lib/trust-pages";
import { RATE_LIMITS } from "@/lib/rate-limit-config";
import { DEFAULT_TTL_MS } from "@/lib/receipt-cache";
import { HISTORY_LIMIT } from "@/lib/verify/history";
import { translations } from "@/lib/i18n/translations";
import sitemap from "@/app/sitemap";

const ROOT = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
function walk(dir: string): string[] {
  return readdirSync(join(ROOT, dir)).flatMap((n) => {
    const p = join(dir, n);
    return statSync(join(ROOT, p)).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

describe("maintainer identity", () => {
  it("names Joelorbit, credits cheki and gives no email", () => {
    const about = JSON.stringify(ABOUT);
    expect(about).toContain("https://github.com/Joelorbit");
    expect(about).toContain("https://github.com/1RB/cheki");
    expect(JSON.stringify(TRUST_PAGES)).not.toMatch(/[\w.]+@[\w-]+\.\w+/);
  });
});

describe("privacy matches the code", () => {
  const t = trustPageText(PRIVACY);

  it("quotes the real rate limits and cache lifetime", () => {
    expect(t).toContain(`${RATE_LIMITS.verify.limit} checks a minute`);
    expect(t).toContain(`${RATE_LIMITS.batch.limit} batch requests a minute`);
    expect(t).toContain(`${RATE_LIMITS.contribute.limit} contributions every ${RATE_LIMITS.contribute.windowMs / 60_000} minutes`);
    expect(t).toContain(`up to ${DEFAULT_TTL_MS / 3_600_000} hours`);
    expect(t).toContain(`last ${HISTORY_LIMIT} receipts`);
  });

  it("only confirmed receipts are cached, failures never", () => {
    const route = read("src/app/api/verify/route.ts");
    expect(route).toMatch(/if \(verificationState\(payload\) === "verified"\) setCached\(/);
    expect(t).toMatch(/Failed checks are never kept/);
  });

  it("chek sets no cookies and has no database", () => {
    for (const f of walk("src")) {
      const src = read(f);
      expect(src, f).not.toMatch(/document\.cookie\s*=|cookies\(\)\.set|\.cookies\.set\(/);
    }
    const pkg = read("package.json");
    expect(pkg).not.toMatch(/"(pg|mysql2|mongodb|@prisma\/client|redis|ioredis|@upstash\/redis|@vercel\/kv|better-sqlite3)"/);
    expect(t).toMatch(/no accounts and no database/);
  });

  it("links only to this project", () => {
    for (const l of trustPageLinks(PRIVACY).filter((x) => /^https?:/.test(x.href))) {
      expect(l.href).toMatch(/^https:\/\/github\.com\/Joelorbit\/chek/);
    }
  });
});

describe("contact", () => {
  it("offers GitHub issues, no personal email", () => {
    const hrefs = trustPageLinks(CONTACT).map((l) => l.href);
    expect(hrefs).toContain("https://github.com/Joelorbit/chek/issues");
    // New-bank requests use the repo's issue form, so they get its bank-wanted label.
    expect(hrefs).toContain("https://github.com/Joelorbit/chek/issues/new?template=bank-request.yml");
    expect(read(".github/ISSUE_TEMPLATE/bank-request.yml")).toMatch(/^name: /m);
    expect(trustPageText(CONTACT)).not.toMatch(/@[a-z0-9-]+\.[a-z]{2,}/i);
  });

  it("/banks opens the same bank-request form, not a label the repo does not have", () => {
    const page = read("src/app/banks/page.tsx");
    expect(page).toContain("href={NEW_BANK_ISSUE_URL}");
    expect(page).not.toMatch(/issues\/new\?labels=/);
    expect(read(".github/ISSUE_TEMPLATE/bank-request.yml")).toMatch(/^labels: \["bank-wanted"\]$/m);
  });
});

describe("wiring", () => {
  it("each trust page is in the sitemap, dated by its own update", () => {
    const entries = sitemap();
    for (const p of TRUST_PAGES) {
      const e = entries.find((x) => x.url === `https://chek.shees.pro.et${p.path}`);
      expect(e, p.path).toBeDefined();
      expect(new Date(e!.lastModified!).toISOString().slice(0, 10)).toBe(p.updated);
    }
  });

  it("each page links the other two in its content (link-audit counts only <main> links)", () => {
    for (const p of TRUST_PAGES) {
      const hrefs = new Set(trustPageLinks(p).map((l) => l.href));
      for (const other of TRUST_PAGES.filter((o) => o !== p)) expect(hrefs.has(other.path), `${p.path} -> ${other.path}`).toBe(true);
    }
  });

  it("the footer links all three, labelled in every language", () => {
    const chrome = read("src/components/Chrome.tsx");
    for (const p of ["/about", "/privacy", "/contact"]) expect(chrome).toContain(`href="${p}"`);
    for (const [loc, tr] of Object.entries(translations)) {
      const f = (tr as { footer: Record<string, string> }).footer;
      for (const k of ["about", "privacy", "contact"]) expect(f[k], `${loc}.footer.${k}`).toBeTruthy();
    }
  });

  it("each page has a canonical, an H1 and a dated update", () => {
    for (const p of TRUST_PAGES) {
      expect(p.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(p.heading.length).toBeGreaterThan(3);
      expect(read(`src/app${p.path}/page.tsx`)).toMatch(/trustPageMetadata\(/);
    }
  });
});
