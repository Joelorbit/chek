import Link from "next/link";
import { Logo } from "./Logo";

export const REPO = "https://github.com/Joelorbit/chek";

export function Header() {
  return (
    <header className="top">
      <Link href="/" className="brand" aria-label="chek, home"><Logo /><span>chek</span></Link>
      <nav>
        <Link href="/docs">Docs</Link>
        <a href={REPO}>GitHub</a>
      </nav>
    </header>
  );
}
