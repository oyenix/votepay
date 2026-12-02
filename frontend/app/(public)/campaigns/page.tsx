// File: frontend/app/(public)/campaigns/page.tsx
"use client";

import { Calendar, Search, SearchX, Tag, Trophy } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CardSkeleton, EmptyState, Spinner, StatusBadge } from "@/components/ui";
import { api } from "@/lib/api";
import { fmtDate, gradientFor, naira } from "@/lib/format";
import { useTitle } from "@/lib/hooks";
import type { Campaign } from "@/lib/types";

const PAGE = 50;
const FILTERS = [
  { key: "active", label: "Live" },
  { key: "ended", label: "Ended" },
  { key: "", label: "All" },
];

export default function ExplorePage() {
  useTitle("Explore campaigns · VotePay");
  const [status, setStatus] = useState("active");
  const [items, setItems] = useState<Campaign[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");

  async function load(nextOffset: number, statusKey: string) {
    const qs = new URLSearchParams({ limit: String(PAGE), offset: String(nextOffset) });
    if (statusKey) qs.set("status", statusKey);
    return api<Campaign[]>(`/campaigns?${qs}`);
  }

  async function firstPage(statusKey: string) {
    setLoading(true);
    setError(false);
    try {
      const data = await load(0, statusKey);
      setItems(data);
      setOffset(data.length);
      setHasMore(data.length === PAGE);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    firstPage(status);
  }, [status]);

  async function loadMore() {
    setLoadingMore(true);
    try {
      const data = await load(offset, status);
      setItems((all) => [...all, ...data]);
      setOffset(offset + data.length);
      setHasMore(data.length === PAGE);
    } catch {
      setError(true);
    } finally {
      setLoadingMore(false);
    }
  }

  const shown = items.filter((c) => c.title.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div className="container-x py-12 md:py-16">
      <span className="sticker -rotate-2 bg-bubble">🔥 who&apos;s winning?</span>
      <h1 className="h1 mt-5">Explore campaigns</h1>
      <p className="mt-4 text-lg font-medium text-muted">Find a contest and vote for your favourite.</p>

      <div className="mt-8 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full md:max-w-sm">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
          <input
            className="input pl-11"
            placeholder="Search campaigns…"
            aria-label="Search campaigns"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="flex gap-1 rounded-full border-2 border-ink bg-white p-1 shadow-pop" role="tablist">
          {FILTERS.map((f) => (
            <button
              key={f.label}
              role="tab"
              aria-selected={status === f.key}
              onClick={() => setStatus(f.key)}
              className={`tab ${status === f.key ? "tab-active" : ""}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-8">
        {loading ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        ) : error && !items.length ? (
          <EmptyState
            icon={<SearchX className="h-6 w-6" />}
            title="We couldn't load campaigns."
            action={
              <button className="btn btn-primary" onClick={() => firstPage(status)}>
                Try again
              </button>
            }
          />
        ) : !shown.length ? (
          <EmptyState
            icon={<SearchX className="h-6 w-6" />}
            title="No campaigns here yet"
            text="Check back soon, or start your own."
            action={
              <Link href="/register" className="btn btn-primary">
                Start a campaign
              </Link>
            }
          />
        ) : (
          <>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {shown.map((c) => (
                <CampaignCard key={c.id} c={c} />
              ))}
            </div>
            {hasMore && (
              <div className="mt-10 flex justify-center">
                <button className="btn btn-secondary" onClick={loadMore} disabled={loadingMore}>
                  {loadingMore && <Spinner className="h-4 w-4" />}
                  Load more
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function CampaignCard({ c }: { c: Campaign }) {
  return (
    <Link href={`/c/${c.id}`} className="card card-hover group flex flex-col overflow-hidden">
      <div className={`relative flex h-36 items-center justify-center overflow-hidden border-b-2 border-ink bg-gradient-to-br ${gradientFor(c.id)}`}>
        <span className="font-display text-[88px] font-extrabold leading-none text-ink/85 transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110">
          {c.title.trim()[0]?.toUpperCase()}
        </span>
        <div className="absolute left-4 top-4">
          <StatusBadge status={c.status} />
        </div>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h3 className="h3 line-clamp-2">{c.title}</h3>
        <p className="mt-2 line-clamp-2 text-sm text-muted">{c.description || "No description yet."}</p>
        <div className="mt-auto space-y-2 pt-5 text-sm">
          {c.campaign_type === "awards" ? (
            <p className="flex w-fit items-center gap-2 rounded-full border-2 border-ink bg-gold px-3 py-0.5 font-bold">
              <Trophy className="h-4 w-4" />
              Award sales
            </p>
          ) : (
            <p className="flex w-fit items-center gap-2 rounded-full border-2 border-ink bg-brand px-3 py-0.5 font-bold">
              <Tag className="h-4 w-4" />
              {naira(c.vote_price_naira)} per vote
            </p>
          )}
          <p className="flex items-center gap-2 text-muted">
            <Calendar className="h-4 w-4" />
            {c.ends_at ? `Ends ${fmtDate(c.ends_at)}` : "No end date"}
          </p>
        </div>
      </div>
    </Link>
  );
}