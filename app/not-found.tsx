import Link from "next/link";

export const metadata = { title: "Page not found — Jaimil Gorajiya" };

export default function NotFound() {
  return (
    <main className="missing">
      <Link href="/" className="logo" aria-label="Jaimil Gorajiya home">J<span>.</span></Link>
      <div>
        <small>404 / Page not found</small>
        <h1>Lost in<br />the code<span>?</span></h1>
        <Link href="/"><small>← Back to home</small></Link>
      </div>
    </main>
  );
}
