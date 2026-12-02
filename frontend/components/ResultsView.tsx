"use client";

import { BarChart2, Crown, List } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { fmtNumber } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import type { CampaignResults, PostResult } from "@/lib/types";
import { CountUp, EmptyState, ProgressBar } from "./ui";

/** Live results grouped by position. Refetches every 10 seconds. */
export function useResults(campaignId: string) {
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const res = useFetch<CampaignResults>(
    async () => {
      const r = await api<CampaignResults>(`/campaigns/${campaignId}/results`);
      setUpdatedAt(new Date());
      return r;
    },
    [campaignId],
    10000
  );
  return { ...res, updatedAt };
}

export function ResultsList({ results }: { results: CampaignResults }) {
  // Track counts between refetches so increased rows can flash green.
  const prev = useRef<Record<string, number>>({});
  const [flashing, setFlashing] = useState<Record<string, number>>({});

  useEffect(() => {
    const next: Record<string, number> = {};
    const bumped: Record<string, number> = {};
    results.posts.forEach((p) =>
      p.candidates.forEach((c) => {
        next[c.candidate_id] = c.vote_count;
        const before = prev.current[c.candidate_id];
        if (before !== undefined && c.vote_count > before) bumped[c.candidate_id] = Date.now();
      })
    );
    prev.current = next;
    if (Object.keys(bumped).length) {
      setFlashing(bumped);
      const t = setTimeout(() => setFlashing({}), 1300);
      return () => clearTimeout(t);
    }
  }, [results]);

  if (!results.posts.length) {
    return (
      <EmptyState
        icon={<BarChart2 className="h-6 w-6" />}
        title="No votes yet. Be the first!"
      />
    );
  }

  return (
    <div className="space-y-6">
      {results.posts.map((p) => (
        <PostResultCard key={p.post_id} post={p} flashing={flashing} />
      ))}
    </div>
  );
}

function PostResultCard({ post, flashing }: { post: PostResult; flashing: Record<string, number> }) {
  const [view, setView] = useState<"list" | "chart">("list");
  const sorted = [...post.candidates].sort((a, b) => b.vote_count - a.vote_count);
  const leader = post.total_votes > 0 ? sorted[0] : null;
  const max = Math.max(1, ...sorted.map((c) => c.vote_count));

  return (
    <section className="card p-5 md:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="h3">{post.post_title}</h2>
          <p className="num mt-1 text-sm text-muted">
            <CountUp value={post.total_votes} /> total votes
          </p>
        </div>
        <div className="flex rounded-full bg-paper p-1" role="tablist">
          <button
            role="tab"
            aria-selected={view === "list"}
            onClick={() => setView("list")}
            className={`tab flex items-center gap-1.5 py-1.5 ${view === "list" ? "tab-active" : ""}`}
          >
            <List className="h-4 w-4" /> List
          </button>
          <button
            role="tab"
            aria-selected={view === "chart"}
            onClick={() => setView("chart")}
            className={`tab flex items-center gap-1.5 py-1.5 ${view === "chart" ? "tab-active" : ""}`}
          >
            <BarChart2 className="h-4 w-4" /> Chart
          </button>
        </div>
      </div>

      {post.total_votes === 0 ? (
        <p className="mt-6 rounded-xl bg-paper px-4 py-6 text-center text-muted">No votes yet. Be the first!</p>
      ) : (
        <>
          {leader && (
            <div className="mt-5 flex items-center gap-4 rounded-2xl border-2 border-gold/70 bg-gold/5 p-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gold/15">
                <Crown className="h-6 w-6 text-gold" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Leading</p>
                <p className="truncate font-display text-lg font-bold">{leader.candidate_name}</p>
                <p className="num text-sm text-muted">
                  {fmtNumber(leader.vote_count)} votes · {leader.percentage.toFixed(1)}%
                </p>
              </div>
            </div>
          )}

          {view === "list" ? (
            <ol className="mt-5 divide-y divide-line">
              {sorted.map((c, i) => (
                <li
                  key={c.candidate_id}
                  className={`-mx-2 flex items-center gap-3 rounded-xl px-2 py-3 ${flashing[c.candidate_id] ? "animate-flash" : ""}`}
                >
                  <span className={`num w-6 text-center font-bold ${i === 0 ? "text-gold" : "text-muted"}`}>{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="mb-1.5 flex items-center justify-between gap-3">
                      <span className="truncate font-semibold">{c.candidate_name}</span>
                      <span className="num shrink-0 text-sm">
                        <span className="font-semibold">
                          <CountUp value={c.vote_count} />
                        </span>
                        <span className="ml-2 text-muted">{c.percentage.toFixed(1)}%</span>
                      </span>
                    </div>
                    <ProgressBar value={c.percentage} color={i === 0 ? "bg-gold" : "bg-brand"} />
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <div className="mt-6 space-y-3" aria-label="Results chart">
              {sorted.map((c, i) => (
                <div key={c.candidate_id} className="grid grid-cols-[110px_1fr] items-center gap-3 sm:grid-cols-[160px_1fr]">
                  <span className="truncate text-sm font-medium">{c.candidate_name}</span>
                  <div className="flex items-center gap-2">
                    <div className="h-7 flex-1 rounded-md bg-paper">
                      <div
                        className={`h-full rounded-md transition-[width] duration-[600ms] ease-out ${i === 0 ? "bg-gold" : "bg-brand"}`}
                        style={{ width: `${(c.vote_count / max) * 100}%` }}
                      />
                    </div>
                    <span className="num w-14 text-right text-sm font-semibold">{fmtNumber(c.vote_count)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

export function ResultsSkeleton() {
  return (
    <div className="space-y-6">
      {[0, 1].map((i) => (
        <div key={i} className="card space-y-4 p-7">
          <div className="skeleton h-6 w-1/3" />
          <div className="skeleton h-20 w-full rounded-2xl" />
          <div className="skeleton h-4 w-full" />
          <div className="skeleton h-4 w-5/6" />
          <div className="skeleton h-4 w-2/3" />
        </div>
      ))}
    </div>
  );
}
