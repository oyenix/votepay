"use client";

import { Info } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ResultsList, ResultsSkeleton, useResults } from "@/components/ResultsView";
import { EmptyState, LiveDot } from "@/components/ui";
import { fmtTime } from "@/lib/format";
import { useTitle } from "@/lib/hooks";

export default function ResultsPage() {
  const { campaignId } = useParams<{ campaignId: string }>();
  const { data, error, loading, updatedAt, reload } = useResults(campaignId);
  useTitle(data ? `Results · ${data.campaign_title} · VotePay` : null);

  return (
    <div className="container-x max-w-4xl py-10 md:py-14">
      {loading ? (
        <>
          <div className="skeleton mb-4 h-4 w-48" />
          <div className="skeleton mb-8 h-12 w-2/3" />
          <ResultsSkeleton />
        </>
      ) : error || !data ? (
        <EmptyState
          icon={<Info className="h-6 w-6" />}
          title="We couldn't load these results."
          action={
            <button className="btn btn-primary" onClick={reload}>
              Try again
            </button>
          }
        />
      ) : (
        <>
          <nav className="text-sm text-muted" aria-label="Breadcrumb">
            <Link href="/campaigns" className="hover:text-ink">
              Campaigns
            </Link>{" "}
            /{" "}
            <Link href={`/c/${campaignId}`} className="hover:text-ink">
              {data.campaign_title}
            </Link>{" "}
            / <span className="text-ink">Results</span>
          </nav>

          <div className="mt-4 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <h1 className="h1">{data.campaign_title}</h1>
              <p className="mt-3 flex items-center gap-2 font-medium">
                <LiveDot /> Live results · updates automatically
              </p>
              {updatedAt && <p className="num mt-1 text-sm text-muted">Last updated {fmtTime(updatedAt)}</p>}
            </div>
            <Link href={`/c/${campaignId}`} className="btn btn-primary shrink-0">
              Vote now
            </Link>
          </div>

          <div className="mt-10">
            <ResultsList results={data} />
          </div>
        </>
      )}
    </div>
  );
}
