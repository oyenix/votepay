import Link from "next/link";
import { Logo } from "./ui";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { label: "Explore campaigns", href: "/campaigns" },
      { label: "How it works", href: "/#how-it-works" },
      { label: "Start a campaign", href: "/register" },
    ],
  },
  {
    title: "Organizers",
    links: [
      { label: "Create a campaign", href: "/dashboard/new" },
      { label: "Organizer dashboard", href: "/dashboard" },
      { label: "Pricing", href: "/#pricing" },
    ],
  },
  {
    title: "Support",
    links: [
      { label: "Help center", href: "/#faq" },
      { label: "Contact us", href: "mailto:support@votepay.ng" },
      { label: "Terms", href: "#" },
      { label: "Privacy", href: "#" },
    ],
  },
];

export function Footer() {
  return (
    <footer className="bg-ink text-white">
      <div className="container-x grid gap-10 py-14 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div>
          <Logo light />
          <p className="mt-4 max-w-xs text-white/60">Pay to vote. Count every naira. Trust every result.</p>
        </div>
        {COLUMNS.map((col) => (
          <div key={col.title}>
            <h4 className="mb-4 text-sm font-semibold text-white">{col.title}</h4>
            <ul className="space-y-3">
              {col.links.map((l) => (
                <li key={l.label}>
                  <Link href={l.href} className="text-sm text-white/60 transition-colors hover:text-white">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-white/10">
        <div className="container-x flex flex-col gap-2 py-6 text-sm text-white/50 md:flex-row md:items-center md:justify-between">
          <p>© 2026 VotePay. Payments secured by Flutterwave.</p>
          <p>Made in Nigeria 🇳🇬</p>
        </div>
      </div>
    </footer>
  );
}
