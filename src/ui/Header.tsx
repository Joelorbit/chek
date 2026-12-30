import Link from "next/link";
import { Mark } from "./Mark";

export const REPO = "https://github.com/Joelorbit/chek";

export const Header = () => (
  <header className="top">
    <Link href="/" className="brand"><Mark />chek</Link>
    <nav aria-label="Main">
      <Link href="/docs">Docs</Link>
      <a href={REPO}>GitHub</a>
    </nav>
  </header>
);
