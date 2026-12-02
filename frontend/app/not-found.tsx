import Link from "next/link";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="container-x flex flex-1 flex-col items-center justify-center py-24 text-center">
        <p className="num bg-gradient-to-br from-brand to-teal-600 bg-clip-text text-[120px] font-bold leading-none text-transparent md:text-[160px]">
          404
        </p>
        <h2 className="h2 mt-4">This page went missing</h2>
        <p className="mt-3 max-w-md text-muted">The link may be broken or the campaign may have been removed.</p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link href="/" className="btn btn-primary">
            Go home
          </Link>
          <Link href="/campaigns" className="btn btn-secondary">
            Explore campaigns
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
