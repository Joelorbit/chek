import { ImageResponse } from "next/og";

export const runtime = "nodejs";
export const alt = "chek: check an Ethiopian receipt against the bank's own record";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 80, background: "#faf9f7", color: "#1c1814" }}>
        <div style={{ display: "flex", fontSize: 44 }}>chek</div>
        <div style={{ display: "flex", fontSize: 84, lineHeight: 1.1, letterSpacing: "-0.03em", maxWidth: 960 }}>Is the receipt real? Ask the bank.</div>
        <div style={{ display: "flex", fontSize: 32, color: "#5c5248" }}>chek.shees.pro.et</div>
      </div>
    ),
    size,
  );
}
