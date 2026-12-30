/**
 * The homepage. A server component: the only client islands are the checker
 * (VerifyPanel) and translated strings.
 */
import "./home/home.css";
import { Fragment } from "react";
import Link from "next/link";
import { banks } from "@/lib/banks";
import { linkOutBankList, linkOutNote } from "@/lib/bank-counts";
import { DEFINITION } from "@/lib/site-schema";
import { Nav, Footer } from "@/components/Chrome";
import { BankLogoByName } from "@/components/BankLogo";
import { VerifyPanel } from "@/components/verify/VerifyPanel";
import { T } from "@/components/home/T";

/** How a project uses chek (the "for business" section). */
const BUSINESS_USES = [
  { title: "Counter", body: "Paste the link or scan the QR before the goods leave. Compare the amount, the receiver and the date with what you expect." },
  { title: "Online orders", body: "Your server calls POST /api/v1/confirm with the order. chek checks the amount, the receiver, the time and that no other order used the receipt." },
  { title: "Reconciliation", body: "POST /api/verify/batch checks up to 20 receipts per call." },
];

const FEATURES = [
  { title: "Asks the bank", body: "Each check reads the bank's own receipt record. A screenshot, a QR code or an SMS is never accepted as proof." },
  { title: "Real is not the same as paid", body: "A real receipt can be for another shop, another amount or last month. The confirm API checks all of that; the checker shows you what to compare." },
  { title: "One receipt, one order", body: "The confirm API refuses a receipt that another order already used." },
  { title: "QR, photo and OCR", body: "Scan the QR with your camera, paste a screenshot, or let OCR read the transaction number." },
  { title: "Same JSON for every bank", body: "Every bank returns the same response shape. Write the integration once." },
  { title: "No database", body: "No accounts and no customer records. Receipt details are held in memory only, and used receipts are remembered as hashes." },
];

/**
 * Break opportunities after "/", "?", "&" and "." so a long endpoint wraps at
 * its own separators on a phone instead of mid-word. Desktop keeps the URL on
 * one line (white-space: nowrap), where <wbr> does nothing.
 */
function breakableUrl(url: string) {
  return url.split(/(?<=[/?&.])/).map((part, i) => (
    <Fragment key={i}>{i > 0 && <wbr />}{part}</Fragment>
  ));
}

export function HomePage() {
  const live = banks.filter((b) => b.status === "live");
  // Telebirr and M-Pesa block cloud servers: chek.shees.pro.et opens their official
  // receipt page instead of checking them, so they are not counted as direct.
  const direct = live.filter((b) => !b.geoBlocked);
  const linkOut = live.length - direct.length;
  const research = banks.filter((b) => b.status === "soon").length;

  return (
    <>
      <Nav />
      <main>
        <section className="container hp-hero">
          <div className="hp-hero-grid">
            <div className="hp-hero-copy">
              <h1 className="hp-title">
                <T k="hero.titleLead" />
              </h1>
              {/* The shared definition sentence (site-schema.ts), the same words
                  as the Organization and WebApplication JSON-LD. Server-rendered. */}
              <p className="hp-definition">{DEFINITION}</p>
            </div>

            <div id="verify" className="hp-panel">
              <VerifyPanel />
            </div>
          </div>
        </section>

        <section className="container hp-section">
          <h2 className="hp-h2">The banks publish receipts on public pages</h2>
          <p className="hp-p">
            Ethiopian banks and wallets publish each transaction receipt at a public address. chek asks that page,
            reads it, and returns the same JSON for every bank, with the source link so you can open it yourself.
          </p>
          {linkOut > 0 && <p className="hp-p">{linkOutNote()}</p>}
          <p className="hp-p">
            The two most checked: <Link href="/banks/cbe" prefetch={false}>check a CBE receipt</Link> from its
            mbreciept.cbe.com.et link, or <Link href="/banks/telebirr" prefetch={false}>check a Telebirr receipt</Link> on
            Ethio Telecom&apos;s official receipt page, transactioninfo.ethiotelecom.et.
          </p>
          <div className="hp-term">
            <div className="hp-term-bar" aria-hidden="true">
              <span /><span /><span />
              <code>chek --list-endpoints</code>
            </div>
            <ul className="hp-endpoints">
              {live.map((b) => (
                <li key={b.code}>
                  <Link href={`/banks/${b.code}`} prefetch={false} className="hp-endpoint">
                    <span className="hp-endpoint-name">
                      <span className="hp-dot" style={{ background: b.color }} aria-hidden="true" />
                      {b.shortName}
                    </span>
                    <span className="hp-endpoint-url">{breakableUrl(b.endpointFormat)}</span>
                    {/* Label the exception only: the two link-out wallets. */}
                    {b.geoBlocked && <span className="hp-badge" data-tone="amber">Official page</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="container hp-section hp-features">
          <div>
            <h2 className="hp-h2">What a check does</h2>
          </div>
          <ol className="hp-feature-list">
            {FEATURES.map((f) => (
              <li key={f.title}>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="container hp-section hp-features">
          <div>
            <h2 id="business" className="hp-h2" style={{ scrollMarginTop: "80px" }}>Receipt verification for your business</h2>
            <p className="hp-p">Fake screenshots and made-up references fail because the bank has no record of them. Reused and wrong-amount receipts are real, so your server must check them against the order.</p>
            <p className="hp-p"><Link href="/docs#confirm" prefetch={false}>Set up the confirm API</Link></p>
          </div>
          <ol className="hp-feature-list">
            {BUSINESS_USES.map((f) => (
              <li key={f.title}>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="container hp-section">
          <h2 className="hp-h2">{direct.length} banks and wallets checked directly</h2>
          <p className="hp-p">
            {linkOut > 0 && <>Plus {linkOutBankList()} through their official receipt pages. </>}
            <Link href="/banks" prefetch={false}>{research} more in research</Link>. All use public receipt pages.
          </p>
          <ul className="hp-banks">
            {live.map((b) => (
              <li key={b.code}>
                <Link href={`/banks/${b.code}`} prefetch={false} className="hp-bank">
                  <BankLogoByName code={b.code} size={32} />
                  <span className="hp-bank-text">
                    <span className="hp-bank-name">{b.shortName}</span>
                    {b.geoBlocked && <span className="hp-badge" data-tone="amber">Official page</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <Footer />
    </>
  );
}
