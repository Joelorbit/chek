import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "API Documentation",
  description:
    "REST API for Ethiopian bank receipts: check a receipt with the bank, and confirm it pays for an order.",
  alternates: {
    canonical: "/docs",
  },
  openGraph: {
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "chek - verify Ethiopian receipts for free" }],
    title: "chek API Documentation",
    description:
      "Check a receipt with the bank, and confirm it pays for an order.",
    type: "website",
    url: "https://chek.shees.pro.et/docs",
  },
  twitter: {
    card: "summary_large_image",
    title: "chek API Documentation",
    description:
      "Check a receipt with the bank, and confirm it pays for an order.",
  },
};

export default function DocsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
