// File: frontend/app/dashboard/page.tsx
"use client";

import { ExternalLink, Plus, Vote } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CAMPAIGNS_CHANGED } from "@/components/Notifications";
import { EmptyState, RowSkeleton, StatusBadge } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDate, naira } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import type { Campaign, CampaignStatus } from "@/lib/types";

const FILTERS: { key: CampaignStatus | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "active", label: "Live" },
  { key: "draft", label: "Draft" },
  { key: "paused", label: "Paused" },
  { key: "ended", label: "Ended" },
];

export default function DashboardPage() {
  const { user } = useAuth();
  const [filter, setFilter] = useState<CampaignStatus | "all">("all");

  // Campaigns you created plus ones you were added to as an admin.
  const { data, loading, error, reload } = useFetch<Campaign[]>(
    user ? () => api<Campaign[]>("/campaigns/mine", { auth: true }) : null,
    [user?.id]
  );

  // Reload when an invite is accepted from the popup or bell.
  useEffect(() => {
    const onChange = () => reload();
    window.addEventListener(CAMPAIGNS_CHANGED, onChange);
    return () => window.removeEventListener(CAMPAIGNS_CHANGED, onChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mine = data || [];
  const shown = filter === "all" ? mine : mine.filter((c) => c.status === filter);
  const stats = [
    { label: "Total campaigns", value: mine.length },
    { label: "Live", value: mine.filter((c) => c.status === "active").length },
    { label: "Drafts", value: mine.filter((c) => c.status === "draft").length },
    { label: "Ended", value: mine.filter((c) => c.status === "ended").length },
  ];

  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="h2">Your campaigns</h1>
        <Link href="/dashboard/new" className="btn btn-primary btn-sm md:h-12 md:px-5">
          <Plus className="h-5 w-5" /> New campaign
        </Link>
      </div>

      <div className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="card p-5">
            <p className="text-sm text-muted">{s.label}</p>
            <p className="num mt-1 text-3xl font-bold">{loading ? "–" : s.value}</p>
          </div>
        ))}
      </div>

      <div className="no-scrollbar mt-8 flex gap-1 overflow-x-auto" role="tablist">
        {FILTERS.map((f) => (
          <button key={f.key} role="tab" aria-selected={filter === f.key} onClick={() => setFilter(f.key)} className={`tab ${filter === f.key ? "tab-active" : ""}`}>
            {f.label}
          </button>
        ))}
      </div>

      <div className="mt-5">
        {loading ? (
          <div className="card divide-y divide-line px-5">
            {[0, 1, 2].map((i) => (
              <RowSkeleton key={i} />
            ))}
          </div>
        ) : error ? (
          <EmptyState
            icon={<Vote className="h-6 w-6" />}
            title="We couldn't load campaigns."
            action={
              <button className="btn btn-primary" onClick={reload}>
                Try again
              </button>
            }
          />
        ) : !mine.length ? (
          <EmptyState
            icon={<Vote className="h-6 w-6" />}
            title="You haven't created a campaign yet"
            text="Create your first campaign and start collecting votes today."
            action={
              <Link href="/dashboard/new" className="btn btn-primary">
                Create campaign
              </Link>
            }
          />
        ) : !shown.length ? (
          <p className="card px-6 py-10 text-center text-muted">No campaigns with this status.</p>
        ) : (
          <>
            {/* Desktop table */}
            <div className="card hidden overflow-hidden md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line bg-paper text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Campaign</th>
                    <th className="px-5 py-3 font-semibold">Status</th>
                    <th className="px-5 py-3 font-semibold">Price</th>
                    <th className="px-5 py-3 font-semibold">Ends</th>
                    <th className="px-5 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {shown.map((c) => (
                    <tr key={c.id} className="hover:bg-paper/60">
                      <td className="px-5 py-4">
                        <p className="flex items-center gap-2 font-semibold">
                          {c.title}
                          {c.role === "admin" && <AdminPill />}
                        </p>
                        <p className="text-xs text-muted">Created {fmtDate(c.created_at)}</p>
                      </td>
                      <td className="px-5 py-4">
                        <StatusBadge status={c.status} />
                      </td>
                      <td className="num px-5 py-4 font-medium">
                        {c.campaign_type === "awards" ? "Award sales" : naira(c.vote_price_naira)}
                      </td>
                      <td className="px-5 py-4 text-muted">{c.ends_at ? fmtDate(c.ends_at) : "No end date"}</td>
                      <td className="px-5 py-4">
                        <div className="flex items-center justify-end gap-1">
                          <Link href={`/dashboard/campaigns/${c.id}`} className="btn btn-secondary btn-sm">
                            Manage
                          </Link>
                          <Link href={`/c/${c.id}`} target="_blank" aria-label="View public page" title="View public page" className="rounded-lg p-2.5 text-muted hover:bg-paper hover:text-ink">
                            <ExternalLink className="h-4 w-4" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="space-y-4 md:hidden">
              {shown.map((c) => (
                <div key={c.id} className="card p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 font-semibold">
                        {c.title}
                        {c.role === "admin" && <AdminPill />}
                      </p>
                      <p className="text-xs text-muted">Created {fmtDate(c.created_at)}</p>
                    </div>
                    <StatusBadge status={c.status} />
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <p className="text-xs text-muted">{c.campaign_type === "awards" ? "Type" : "Price per vote"}</p>
                      <p className="num font-semibold">{c.campaign_type === "awards" ? "Award sales" : naira(c.vote_price_naira)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted">Ends</p>
                      <p className="font-medium">{c.ends_at ? fmtDate(c.ends_at) : "No end date"}</p>
                    </div>
                  </div>
                  <div className="mt-4 flex gap-2">
                    <Link href={`/dashboard/campaigns/${c.id}`} className="btn btn-secondary btn-sm flex-1">
                      Manage
                    </Link>
                    <Link href={`/c/${c.id}`} target="_blank" aria-label="View public page" className="btn btn-ghost btn-sm">
                      <ExternalLink className="h-4 w-4" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}

function AdminPill() {
  return (
    <span className="rounded-full border-2 border-ink bg-grape px-2 py-0.5 font-display text-[10px] font-extrabold tracking-wider text-white">
      ADMIN
    </span>
  );
}