import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import localFont from "next/font/local";
import { REPO } from "@/ui/Header";
import "./globals.css";

const display = localFont({ src: "./fonts/funnel-display.woff2", variable: "--display", weight: "300 800" });
const sans = localFont({ src: "./fonts/funnel-sans.woff2", variable: "--sans", weight: "300 800" });
const mono = localFont({ src: "./fonts/martian-mono.woff2", variable: "--mono", weight: "100 800", preload: false, declarations: [{ prop: "font-stretch", value: "75% 112.5%" }] });

export const metadata: Metadata = {
  metadataBase: new URL("https://check.pro.et"),
  title: { default: "Check: is this payment real?", template: "%s, Check" },
  description: "Paste the receipt your customer sent. Check asks Telebirr, CBE, Abyssinia and 15 more Ethiopian banks and wallets whether the money really came.",
  alternates: { canonical: "./" },
  openGraph: { siteName: "Check", type: "website" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#ffffff" };

export default async function Layout({ children }: { children: React.ReactNode }) {
  await connection();
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body>
        {children}
        <footer>
          <p>check.pro.et only reads receipts. It never holds money, asks for a password or saves what you send.</p>
          <p>Not run by any bank. The logos belong to their banks. <a href={REPO}>Read the code</a></p>
        </footer>
      </body>
    </html>
  );
}
