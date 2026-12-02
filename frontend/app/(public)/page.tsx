// File: frontend/app/(public)/page.tsx
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  Check,
  Lock,
  Plus,
  PlusCircle,
  Share2,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { LeaderboardMock } from "@/components/LeaderboardMock";

const STATS = [
  { value: "₦50", label: "Minimum price per vote", bg: "bg-brand" },
  { value: "1–100", label: "Votes per payment", bg: "bg-bubble" },
  { value: "Real-time", label: "Live results after every payment", bg: "bg-sky" },
  { value: "100%", label: "Votes backed by a confirmed payment", bg: "bg-gold" },
];

const TICKER = ["PAGEANTS", "AWARDS", "SUG ELECTIONS", "TALENT SHOWS", "FACE OF THE FACULTY", "MR & MISS CAMPUS", "DEPARTMENTAL DINNERS"];

const STEPS = [
  {
    icon: PlusCircle,
    title: "Create your campaign",
    text: 'Set a title, a price per vote and the dates. Add positions like "Best Dressed" or "School President", then add candidates to each one.',
    bg: "bg-brand",
    tilt: "md:-rotate-2",
  },
  {
    icon: Share2,
    title: "Share your link",
    text: "Go live and share your campaign page anywhere — WhatsApp, Instagram, X or your school group chat.",
    bg: "bg-bubble",
    tilt: "md:rotate-1",
  },
  {
    icon: BarChart3,
    title: "Watch votes roll in",
    text: "Voters pick a candidate, choose how many votes, and pay. Votes land on the live leaderboard the moment the payment clears.",
    bg: "bg-sky",
    tilt: "md:-rotate-1",
  },
];

const CHECKLIST = [
  "Multiple positions in one campaign",
  "Unlimited candidates per position",
  "Set your own price per vote",
  "Pause or end voting any time",
  "Live earnings dashboard",
];

const TRUST = [
  {
    icon: ShieldCheck,
    title: "Payment-verified votes",
    text: "A vote is only counted after Flutterwave confirms the payment. No payment, no vote.",
    bg: "bg-brand",
  },
  {
    icon: Lock,
    title: "Server-side pricing",
    text: "The price is set by the organizer and calculated on our servers. Nobody can tamper with the amount.",
    bg: "bg-gold",
  },
  {
    icon: Activity,
    title: "Live, transparent results",
    text: "Anyone can open the results page and watch the count update in real time.",
    bg: "bg-bubble",
  },
];

const FAQ = [
  {
    q: "How do voters pay?",
    a: "Voters pay through Flutterwave using card, bank transfer, USSD or bank account. They don't need a VotePay account.",
  },
  { q: "When is my vote counted?", a: "As soon as Flutterwave confirms your payment. This usually takes a few seconds." },
  {
    q: "Can I buy more than one vote?",
    a: "Yes. You can buy between 1 and 100 votes for a candidate in a single payment.",
  },
  {
    q: "What happens if my payment fails?",
    a: "No vote is counted and you are not charged. You can try again from the campaign page.",
  },
  { q: "How much does VotePay take?", a: "VotePay keeps 10% of each payment. The organizer earns the other 90%." },
  { q: "What's the lowest price I can set per vote?", a: "₦50.00." },
  {
    q: "Can I sell awards instead of running a vote?",
    a: "Yes. Create an award-sales campaign, set a price for each award, and the first person to pay wins it. Their chosen winner's name goes on the award straight away.",
  },
];

export default function LandingPage() {
  return (
    <>
      {/* ── Hero ─────────────────────────────────────────────────────── */}
      <section className="bg-dots relative overflow-hidden pb-16 pt-12 md:pb-24 md:pt-20">
        <div className="container-x relative grid items-center gap-16 lg:grid-cols-[1.2fr_1fr]">
          <div>
            <span className="sticker -rotate-2 bg-white">🇳🇬 Built for Nigerian contests, awards & elections</span>
            <h1 className="h1 mt-7">
              Every vote paid.
              <br />
              Every <span className="marker">naira</span> counted.
            </h1>
            <p className="mt-7 max-w-xl text-lg font-medium text-ink/75">
              VotePay lets you run paid voting campaigns for pageants, awards, school elections and talent shows. Voters
              pay securely with Flutterwave, and every vote is counted only after the payment is confirmed.
            </p>
            <div className="mt-9 flex flex-col gap-4 sm:flex-row">
              <Link href="/register" className="btn btn-primary h-14 px-7 text-base">
                Start a campaign <ArrowUpRight className="h-5 w-5" strokeWidth={3} />
              </Link>
              <Link href="/campaigns" className="btn btn-secondary h-14 px-7 text-base">
                Explore live campaigns
              </Link>
            </div>
            <p className="mt-7 flex flex-wrap items-center gap-2 text-sm font-semibold text-muted">
              <Zap className="h-4 w-4 fill-gold text-ink" />
              Card · Bank transfer · USSD · Bank account — powered by Flutterwave
            </p>
          </div>

          <div className="relative flex justify-center lg:justify-end">
            <span className="sticker absolute -left-6 -top-8 z-10 hidden -rotate-12 animate-float bg-gold [--r:-12deg] md:inline-flex">
              💸 ₦50 min
            </span>
            <span className="sticker absolute -bottom-6 left-6 z-10 rotate-6 animate-float bg-grape text-white [--r:6deg] [animation-delay:1s]">
              <Sparkles className="h-4 w-4" /> no cap, every vote counts
            </span>
            <LeaderboardMock />
          </div>
        </div>
      </section>

      {/* ── Ticker ───────────────────────────────────────────────────── */}
      <div className="-rotate-1 overflow-hidden border-y-2 border-ink bg-ink py-3.5" aria-hidden>
        <div className="flex w-max animate-marquee">
          {[0, 1].map((k) => (
            <div key={k} className="flex shrink-0 items-center">
              {TICKER.map((t) => (
                <span key={t} className="flex items-center gap-6 px-6 font-display text-xl font-extrabold tracking-tight text-brand md:text-2xl">
                  {t} <span className="text-bubble">✦</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* ── Stats ─────────────────────────────────────────────────────── */}
      <section className="container-x pt-16 md:pt-24">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-5">
          {STATS.map((s, i) => (
            <div key={s.label} className={`card ${s.bg} p-5 md:p-6 ${i % 2 ? "rotate-1" : "-rotate-1"}`}>
              <p className="num text-3xl font-extrabold md:text-4xl">{s.value}</p>
              <p className="mt-1 text-sm font-semibold text-ink/75">{s.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── How it works ─────────────────────────────────────────────── */}
      <section id="how-it-works" className="container-x scroll-mt-24 py-20 md:py-28">
        <div className="text-center">
          <span className="sticker rotate-2 bg-sky">step by step 👇</span>
          <h2 className="h2 mt-5">How VotePay works</h2>
          <p className="mt-3 text-lg font-medium text-muted">Three steps from idea to winner.</p>
        </div>
        <div className="mt-14 grid gap-6 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <div key={s.title} className={`card card-hover ${s.bg} p-7 ${s.tilt}`}>
              <div className="flex items-center justify-between">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-ink bg-white shadow-pop">
                  <s.icon className="h-7 w-7" strokeWidth={2.25} />
                </div>
                <span className="num text-6xl font-extrabold text-ink/20">0{i + 1}</span>
              </div>
              <h3 className="h3 mt-7">{s.title}</h3>
              <p className="mt-2 font-medium text-ink/75">{s.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── For organizers ───────────────────────────────────────────── */}
      <section id="organizers" className="scroll-mt-24 border-y-2 border-ink bg-grape py-20 text-white md:py-28">
        <div className="container-x grid items-center gap-16 lg:grid-cols-2">
          <div>
            <span className="sticker -rotate-2 bg-brand text-ink">FOR ORGANIZERS</span>
            <h2 className="h2 mt-5">Run your contest. We handle the money.</h2>
            <p className="mt-5 text-lg font-medium text-white/85">
              No spreadsheets, no screenshots of transfer receipts, no arguments about the count. VotePay collects every
              payment, confirms it with Flutterwave, and credits the vote automatically.
            </p>
            <ul className="mt-7 space-y-3">
              {CHECKLIST.map((c) => (
                <li key={c} className="flex items-center gap-3 font-bold">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-brand text-ink">
                    <Check className="h-4 w-4" strokeWidth={3.5} />
                  </span>
                  {c}
                </li>
              ))}
            </ul>
            <Link href="/register" className="btn btn-primary mt-9">
              Create your first campaign <ArrowUpRight className="h-5 w-5" strokeWidth={3} />
            </Link>
          </div>

          <div className="relative flex justify-center">
            <div className="card w-full max-w-md -rotate-2 p-7 text-ink">
              <p className="text-sm font-bold text-muted">Total collected</p>
              <p className="num mt-1 text-5xl font-extrabold md:text-6xl">₦813,000</p>
              <div className="mt-6 space-y-4 border-t-2 border-dashed border-ink/20 pt-6">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-muted">Your earnings (90%)</span>
                  <span className="num text-lg font-extrabold">₦731,700</span>
                </div>
                <div className="h-4 overflow-hidden rounded-full border-2 border-ink bg-white">
                  <div className="h-full w-[90%] border-r-2 border-ink bg-brand" />
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-muted">Platform fee (10%)</span>
                  <span className="num text-lg font-extrabold">₦81,300</span>
                </div>
              </div>
              <p className="mt-6 rounded-2xl border-2 border-ink bg-brand px-4 py-3 text-sm font-bold">
                Available to withdraw: ₦731,700
              </p>
            </div>
            <span className="sticker absolute -right-2 -top-4 rotate-12 bg-gold text-ink">cha-ching 🤑</span>
          </div>
        </div>
      </section>

      {/* ── Trust ─────────────────────────────────────────────────────── */}
      <section className="py-20 md:py-28">
        <div className="container-x">
          <h2 className="h2 text-center">
            Votes you can <span className="marker">trust</span>
          </h2>
          <div className="mt-14 grid gap-6 md:grid-cols-3">
            {TRUST.map((t) => (
              <div key={t.title} className="card card-hover p-7">
                <div className={`flex h-14 w-14 items-center justify-center rounded-full border-2 border-ink ${t.bg}`}>
                  <t.icon className="h-7 w-7" strokeWidth={2.25} />
                </div>
                <h3 className="h3 mt-6">{t.title}</h3>
                <p className="mt-2 font-medium text-muted">{t.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Pricing ───────────────────────────────────────────────────── */}
      <section id="pricing" className="container-x scroll-mt-24 pb-20 md:pb-28">
        <h2 className="h2 text-center">Simple pricing</h2>
        <div className="relative mx-auto mt-12 max-w-lg">
          <div className="card rotate-1 bg-gold p-10 text-center">
            <p className="num text-[110px] font-extrabold leading-none tracking-tighter md:text-[140px]">10%</p>
            <p className="mt-4 font-display text-2xl font-extrabold">of each vote payment. That&apos;s it.</p>
            <p className="mt-3 font-medium text-ink/75">
              No setup fee. No monthly fee. You keep 90% of everything your campaign collects.
            </p>
            <Link href="/register" className="btn btn-dark mt-8 w-full">
              Start a campaign — it&apos;s free
            </Link>
          </div>
          <span className="sticker absolute -left-4 -top-4 -rotate-12 bg-bubble">zero setup fee ✌️</span>
        </div>
      </section>

      {/* ── FAQ ───────────────────────────────────────────────────────── */}
      <section id="faq" className="scroll-mt-24 pb-20 md:pb-28">
        <div className="container-x max-w-3xl">
          <h2 className="h2 text-center">Questions, answered</h2>
          <div className="mt-12 space-y-4">
            {FAQ.map((f) => (
              <details key={f.q} className="card group p-0 [&_summary::-webkit-details-marker]:hidden">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-6 py-5 font-display text-lg font-bold">
                  {f.q}
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-brand transition-transform group-open:rotate-45">
                    <Plus className="h-4 w-4" strokeWidth={3} />
                  </span>
                </summary>
                <p className="px-6 pb-6 font-medium text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ── Final CTA ─────────────────────────────────────────────────── */}
      <section className="border-t-2 border-ink bg-brand">
        <div className="container-x relative flex flex-col items-center py-20 text-center md:py-28">
          <h2 className="font-display text-5xl font-extrabold leading-[0.95] tracking-[-0.04em] md:text-[88px]">
            Ready to crown
            <br />a winner? 👑
          </h2>
          <p className="mt-5 text-lg font-semibold">Set up your campaign in minutes.</p>
          <Link href="/register" className="btn btn-dark mt-9 h-14 px-8 text-base">
            Start a campaign <ArrowUpRight className="h-5 w-5" strokeWidth={3} />
          </Link>
        </div>
      </section>
    </>
  );
}