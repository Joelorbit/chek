import Link from "next/link";
import { Header } from "@/ui/Header";
import { Seal } from "@/ui/Seal";

export default function NotFound() {
  return (
    <>
      <Header />
      <main className="lost">
        <Seal />
        <h1>No such page</h1>
        <Link className="go" href="/">Check a receipt</Link>
      </main>
    </>
  );
}
