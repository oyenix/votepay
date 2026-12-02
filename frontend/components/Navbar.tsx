"use client";

import { ArrowUpRight, Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@/lib/auth";
import { Logo } from "./ui";

const LINKS = [
  { href: "/campaigns", label: "Explore campaigns" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#organizers", label: "For organizers" },
];

export function Navbar() {
  const pathname = usePathname();
  const { hasToken } = useAuth();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => setOpen(false), [pathname]);

  return (
    <header
      className={`sticky top-0 z-50 border-b-2 border-ink bg-paper/90 backdrop-blur-md transition-shadow ${
        scrolled ? "shadow-[0_4px_0_0_#0D0D0D]" : ""
      }`}
    >
      <nav className="container-x flex h-16 items-center justify-between gap-6 md:h-[76px]">
        <Logo />

        <div className="hidden items-center gap-1 rounded-full border-2 border-ink bg-white p-1 shadow-pop lg:flex">
          {LINKS.map((l) => {
            const active = l.href === pathname;
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`rounded-full px-4 py-1.5 text-[15px] font-bold transition-colors ${
                  active ? "bg-ink text-brand" : "text-ink hover:bg-brand"
                }`}
              >
                {l.label}
              </Link>
            );
          })}
        </div>

        <div className="hidden items-center gap-3 lg:flex">
          {hasToken ? (
            <Link href="/dashboard" className="btn btn-primary btn-sm">
              Dashboard <ArrowUpRight className="h-4 w-4" strokeWidth={3} />
            </Link>
          ) : (
            <>
              <Link href="/login" className="btn btn-ghost btn-sm">
                Log in
              </Link>
              <Link href="/register" className="btn btn-primary btn-sm">
                Start a campaign <ArrowUpRight className="h-4 w-4" strokeWidth={3} />
              </Link>
            </>
          )}
        </div>

        <button
          aria-label="Open menu"
          onClick={() => setOpen(true)}
          className="rounded-full border-2 border-ink bg-white p-2 shadow-[2px_2px_0_0_#0D0D0D] lg:hidden"
        >
          <Menu className="h-5 w-5" strokeWidth={2.5} />
        </button>
      </nav>

      {open &&
        createPortal(
          <div className="fixed inset-0 z-[60] flex flex-col bg-brand animate-fadeIn lg:hidden">
            <div className="container-x flex h-16 items-center justify-between border-b-2 border-ink">
              <Logo />
              <button
                aria-label="Close menu"
                onClick={() => setOpen(false)}
                className="rounded-full border-2 border-ink bg-white p-2 shadow-[2px_2px_0_0_#0D0D0D]"
              >
                <X className="h-5 w-5" strokeWidth={2.5} />
              </button>
            </div>
            <div className="container-x flex flex-1 flex-col pt-6">
              {LINKS.map((l, i) => (
                <Link
                  key={l.href}
                  href={l.href}
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between border-b-2 border-ink py-5 font-display text-3xl font-extrabold tracking-tight"
                >
                  {l.label}
                  <span className="num text-base text-ink/50">0{i + 1}</span>
                </Link>
              ))}
              <div className="mt-auto flex flex-col gap-3 pb-8">
                {hasToken ? (
                  <Link href="/dashboard" className="btn btn-dark w-full">
                    Dashboard
                  </Link>
                ) : (
                  <>
                    <Link href="/login" className="btn btn-secondary w-full">
                      Log in
                    </Link>
                    <Link href="/register" className="btn btn-dark w-full">
                      Start a campaign
                    </Link>
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </header>
  );
}