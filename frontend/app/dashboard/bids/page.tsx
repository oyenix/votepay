// File: frontend/app/dashboard/bids/page.tsx
"use client";

import { AlertTriangle, Gavel, Trophy } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/ui";
import { api } from "@/lib/api";
import { fmtDate, naira } from "@/lib/format";
import { useFetch, useTitle } from "@/lib/hooks";
import type { Bid, MyAwardPurchase } from "@/lib/types";

/** Everything the member did as a bidder or award buyer. */
export default function MyBidsPage() {
  useTitle("My bids & awards · VotePay");
  const bids = useFetch<Bid[]>(() => api<Bid[]>("/bids/mine", { auth: true }), [], 30000);
  const buys = useFetch<MyAwardPurchase[]>(() => api<MyAwardPurchase[]>("/awards/purchases/mine", { auth: true }), []);

  return (
    <div className="space-y-10">
      <div>
        <h1 className="h2">My bids &amp; awards</h1>
        <p className="mt-2 text-muted">Every bid you placed and every award you bought, with where each one stands.</p>
      </div>

      <section>
        <h2 className="h3 flex items-center gap-2">
          <Gavel className="h-5 w-5" /> Bids
        </h2>
        <div className="mt-4">
          {bids.loading ? (
            <div className="skeleton h-24 w-full rounded-[20px]" />
          ) : bids.error ? (
            <LoadError onRetry={bids.reload} />
          ) : !bids.data?.length ? (
            <EmptyState icon={<Gavel className="h-6 w-6" />} title="No bids yet" text="When you bid on an award, it shows up here." />
          ) : (
            <ul className="card divide-y divide-line px-5">
              {bids.data.map((b) => {
                const s = bidStatus(b);
                return (
                  <li key={b.id}>
                    <Link href={`/bid/${b.id}`} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
                      <span className="min-w-0">
                        <span className="block truncate font-bold">{b.award_title}</span>
                        <span className="block truncate text-sm text-muted">
                          {b.campaign_title} · {fmtDate(b.created_at)}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-3">
                        <span className="num font-extrabold">{naira(b.amount_naira)}</span>
                        <Pill text={s.text} cls={s.cls} />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <section>
        <h2 className="h3 flex items-center gap-2">
          <Trophy className="h-5 w-5" /> Awards bought
        </h2>
        <div className="mt-4">
          {buys.loading ? (
            <div className="skeleton h-24 w-full rounded-[20px]" />
          ) : buys.error ? (
            <LoadError onRetry={buys.reload} />
          ) : !buys.data?.length ? (
            <EmptyState icon={<Trophy className="h-6 w-6" />} title="No awards bought yet" text="Fixed-price awards you buy show up here." />
          ) : (
            <ul className="card divide-y divide-line px-5">
              {buys.data.map((p) => {
                const s = BUY_STATUS[p.status] || BUY_STATUS.pending;
                return (
                  <li key={p.tx_ref} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <span className="min-w-0">
                      <Link href={`/c/${p.campaign_id}`} className="block truncate font-bold hover:underline">
                        {p.award_title}
                      </Link>
                      <span className="block truncate text-sm text-muted">
                        For {p.winner_name} · {p.campaign_title} · {fmtDate(p.created_at)}
                      </span>
                      {p.note && <span className="mt-1 block text-sm text-muted">{p.note}</span>}
                    </span>
                    <span className="flex shrink-0 items-center gap-3">
                      <span className="num font-extrabold">{naira(p.amount_naira)}</span>
                      <Pill text={s.text} cls={s.cls} />
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

function bidStatus(b: Bid): { text: string; cls: string } {
  if (b.deposit_status === "pending") return { text: "PAYING DEPOSIT", cls: "bg-white" };
  if (b.balance_status === "paid" || b.deposit_status === "applied") return { text: "WON", cls: "bg-gold" };
  if (b.must_pay) return { text: "YOU WON: PAY NOW", cls: "bg-bubble" };
  if (b.deposit_status === "forfeited") return { text: "FORFEITED", cls: "bg-red-100" };
  if (["refunding", "refunded", "refund_failed"].includes(b.deposit_status)) return { text: "REFUNDED", cls: "bg-white text-muted" };
  if (b.award_state === "open") return b.is_leading ? { text: "LEADING", cls: "bg-brand" } : { text: "OUTBID", cls: "bg-amber-100" };
  return { text: "RUNNER-UP", cls: "bg-sky" };
}

const BUY_STATUS: Record<string, { text: string; cls: string }> = {
  successful: { text: "WON", cls: "bg-gold" },
  pending: { text: "PENDING", cls: "bg-white" },
  failed: { text: "FAILED", cls: "bg-red-100" },
  refunded: { text: "REFUNDED", cls: "bg-white text-muted" },
};

function Pill({ text, cls }: { text: string; cls: string }) {
  return (
    <span className={`whitespace-nowrap rounded-full border-2 border-ink px-2.5 py-0.5 font-display text-[11px] font-extrabold tracking-wider ${cls}`}>
      {text}
    </span>
  );
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <EmptyState
      icon={<AlertTriangle className="h-6 w-6" />}
      title="We couldn't load this."
      action={
        <button className="btn btn-primary" onClick={onRetry}>
          Try again
        </button>
      }
    />
  );
}