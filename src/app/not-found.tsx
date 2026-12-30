import Link from "next/link";
import { Header } from "@/ui/Header";

export default function NotFound() {
  return (
    <>
      <Header />
      <main className="lost">
        <h1>No such page</h1>
        <Link className="go" href="/">Check a receipt</Link>
      </main>
    </>
  );
}
