import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { REPO } from "@/ui/Header";
import "./globals.css";

const archivo = localFont({ src: "./fonts/archivo.woff2", variable: "--sans", weight: "100 900", declarations: [{ prop: "font-stretch", value: "62% 125%" }] });
const mono = localFont({ src: "./fonts/martian-mono.woff2", variable: "--mono", weight: "100 800", declarations: [{ prop: "font-stretch", value: "75% 112.5%" }] });

export const metadata: Metadata = {
  metadataBase: new URL("https://sheesh.pro.et"),
  title: { default: "chek: is this payment real?", template: "%s, chek" },
  description: "Paste an Ethiopian bank or Telebirr receipt. chek asks the bank itself and shows what the bank says.",
  alternates: { canonical: "./" },
  openGraph: { siteName: "chek", type: "website" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#FFD21F" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${archivo.variable} ${mono.variable}`}>
      <body>
        {children}
        <footer>
          <p>chek only reads receipts. It never holds money, asks for a password or saves what you check.</p>
          <p>Not run by any bank. <a href={REPO}>Read the code</a></p>
        </footer>
      </body>
    </html>
  );
}
