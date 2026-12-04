// File: frontend/app/(public)/c/[campaignId]/CampaignView.tsx
"use client";

import { BarChart3, Calendar, Clock, Crown, Gavel, Info, Link2, Share2, Tag, Trophy, Users } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useToast } from "@/components/Toast";
import { Avatar, CountUp, EmptyState, ProgressBar, StatusBadge } from "@/components/ui";
import { BidModal } from "@/components/BidModal";
import { BuyAwardModal } from "@/components/BuyAwardModal";
import { VoteModal } from "@/components/VoteModal";
import { ApiError, getPublicCampaign } from "@/lib/api";
import { myBidOn } from "@/lib/bids";
import { countdown, firstName, fmtDate, naira } from "@/lib/format";
import { useFetch, useNow, useTitle } from "@/lib/hooks";
import type { Award, Candidate, CampaignDetail, Post } from "@/lib/types";

export default function CampaignView() {
  const { campaignId } = useParams<{ campaignId: string }>();
  const toast = useToast();
  const { data: campaign, error, loading, refresh } = useFetch<CampaignDetail>(() => getPublicCampaign(campaignId), [campaignId]);
  const now = useNow(1000);
  const [voting, setVoting] = useState<{ candidate: Candidate; post: Post } | null>(null);
  const [buying, setBuying] = useState<Award | null>(null);
  const [bidding, setBidding] = useState<Award | null>(null);
  const [sharedClosed, setSharedClosed] = useState<string | null>(null);
  const openedFromLink = useRef(false);
  useTitle(campaign ? `${campaign.title} · VotePay` : null);

  // Candidate share link: /c/<campaignId>?vote=<candidateId> opens the checkout for that candidate.
  useEffect(() => {
    if (!campaign || openedFromLink.current) return;
    openedFromLink.current = true;
    const candidateId = new URLSearchParams(window.location.search).get("vote");
    if (!candidateId) return;
    for (const post of campaign.posts) {
      const candidate = post.candidates.find((c) => c.id === candidateId);
      if (!candidate) continue;
      if (campaign.status === "active") setVoting({ candidate, post });
      else setSharedClosed(candidate.name);
      document.getElementById(`cand-${candidate.id}`)?.scrollIntoView({ block: "center" });
      return;
    }
  }, [campaign]);

  function closeVote() {
    setVoting(null);
    // Drop ?vote= so a refresh doesn't reopen the checkout.
    const url = new URL(window.location.href);
    if (url.searchParams.has("vote")) {
      url.searchParams.delete("vote");
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  }

  async function shareCandidate(c: Candidate) {
    const url = `${window.location.origin}/c/${campaignId}?vote=${c.id}`;
    const text = `Vote for ${c.name} in ${campaign?.title ?? "this contest"} 🗳️`;
    if (navigator.share) {
      try {
        await navigator.share({ title: text, text, url });
      } catch {}
      return;
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      toast(`Link to vote for ${firstName(c.name)} copied`);
    } catch {}
  }

  if (loading) return <CampaignSkeleton />;
  if (error || !campaign) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <div className="container-x py-20">
        <EmptyState
          icon={<Info className="h-6 w-6" />}
          title={notFound ? "This page went missing" : "We couldn't load this campaign."}
          text={notFound ? "The link may be broken or the campaign may have been removed." : undefined}
          action={
            notFound ? (
              <Link href="/campaigns" className="btn btn-primary">
                Explore campaigns
              </Link>
            ) : (
              <button className="btn btn-primary" onClick={() => window.location.reload()}>
                Try again
              </button>
            )
          }
        />
      </div>
    );
  }

  const price = Number(campaign.vote_price_naira);
  const isActive = campaign.status === "active";
  const timeLeft = isActive && campaign.ends_at ? countdown(campaign.ends_at, now) : null;
  const posts = [...campaign.posts].sort((a, b) => a.sort_order - b.sort_order);
  const isAwards = campaign.campaign_type === "awards";

  async function share() {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: campaign!.title, url });
        return;
      } catch {
        return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied");
    } catch {}
  }

  return (
    <>
      {/* ── Header ───────────────────────────────────────────────── */}
      <section className="relative overflow-hidden border-b-2 border-ink bg-grape pb-12 pt-8 text-white md:pb-16 md:pt-10">
        <div className="bg-grid absolute inset-0" />
        <div className="absolute -right-24 -top-24 h-[360px] w-[360px] rounded-full bg-bubble/50 blur-[100px]" />
        <div className="container-x relative">
          <nav className="text-sm font-semibold text-white/70" aria-label="Breadcrumb">
            <Link href="/campaigns" className="hover:text-white">
              Campaigns
            </Link>{" "}
            / <span className="text-white">{campaign.title}</span>
          </nav>
          {campaign.cover_image_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={campaign.cover_image_url}
              alt={campaign.title}
              className="mt-5 aspect-[1.91/1] w-full max-w-4xl rounded-[24px] border-2 border-ink object-cover shadow-lift"
            />
          )}
          <div className="mt-5">
            <StatusBadge status={campaign.status} />
          </div>
          <h1 className="h1 mt-4 max-w-4xl">{campaign.title}</h1>
          {campaign.description && <p className="mt-4 max-w-3xl text-lg font-medium text-white/85">{campaign.description}</p>}

          <div className="mt-6 flex flex-wrap gap-2">
            {isAwards ? (
              <Chip icon={<Trophy className="h-4 w-4" />}>Award sales · first to pay wins</Chip>
            ) : (
              <Chip icon={<Tag className="h-4 w-4" />}>{naira(price)} per vote</Chip>
            )}
            {campaign.starts_at && <Chip icon={<Calendar className="h-4 w-4" />}>Starts {fmtDate(campaign.starts_at)}</Chip>}
            {campaign.ends_at && <Chip icon={<Calendar className="h-4 w-4" />}>Ends {fmtDate(campaign.ends_at)}</Chip>}
            {timeLeft && (
              <Chip icon={<Clock className="h-4 w-4" />} highlight>
                Voting ends in {timeLeft}
              </Chip>
            )}
          </div>

          <div className="mt-8 flex flex-wrap gap-3">
            {!isAwards && (
              <Link href={`/c/${campaign.id}/results`} className="btn btn-primary">
                <BarChart3 className="h-5 w-5" /> View live results
              </Link>
            )}
            <button onClick={share} className="btn btn-pink" aria-label="Share">
              <Share2 className="h-5 w-5" /> Share
            </button>
          </div>
        </div>
      </section>

      <div className="container-x py-10 md:py-14">
        {sharedClosed && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border-2 border-ink bg-bubble p-4 font-bold shadow-pop">
            <Info className="mt-0.5 h-5 w-5 shrink-0" />
            <p>You followed a link to vote for {sharedClosed}, but voting isn&apos;t open right now.</p>
          </div>
        )}

        {/* ── Not votable banner ─────────────────────────────────── */}
        {!isActive && (
          <div
            className={`mb-10 flex items-start gap-3 rounded-2xl border-2 border-ink p-4 font-bold shadow-pop ${
              campaign.status === "ended" ? "bg-danger text-white" : campaign.status === "paused" ? "bg-gold text-ink" : "bg-white text-ink"
            }`}
          >
            <Info className="mt-0.5 h-5 w-5 shrink-0" />
            <p>
              {campaign.status === "draft" &&
                (isAwards ? "This campaign hasn't started yet. Awards go on sale soon." : "This campaign hasn't started yet. Voting opens soon.")}
              {campaign.status === "paused" &&
                (isAwards ? "Award sales are paused by the organizer. Check back shortly." : "Voting is paused by the organizer. Check back shortly.")}
              {campaign.status === "ended" && isAwards && "Award sales have ended."}
              {campaign.status === "ended" && !isAwards && (
                <>
                  Voting has ended. See the final results.{" "}
                  <Link href={`/c/${campaign.id}/results`} className="underline underline-offset-2">
                    View results
                  </Link>
                </>
              )}
            </p>
          </div>
        )}

        {/* ── Position tabs ──────────────────────────────────────── */}
        {posts.length > 1 && (
          <div className="no-scrollbar sticky top-16 z-30 -mx-5 mb-10 flex gap-2 overflow-x-auto bg-paper/90 px-5 py-3 backdrop-blur md:top-[76px] md:mx-0">
            {posts.map((p) => (
              <a key={p.id} href={`#post-${p.id}`} className="tab border-ink bg-white text-ink shadow-[2px_2px_0_0_#0D0D0D] hover:bg-brand">
                {p.title}
              </a>
            ))}
          </div>
        )}

        {isAwards ? (
          <AwardsGrid awards={campaign.awards} isActive={isActive} onBuy={setBuying} onBid={setBidding} onExpire={refresh} />
        ) : posts.length === 0 ? (
          <EmptyState icon={<Users className="h-6 w-6" />} title="The organizer is still adding candidates. Check back soon." />
        ) : (
          <div className="space-y-16">
            {posts.map((post) => (
              <PostSection
                key={post.id}
                post={post}
                isActive={isActive}
                onVote={(candidate) => setVoting({ candidate, post })}
                onShare={shareCandidate}
              />
            ))}
          </div>
        )}
      </div>

      <BuyAwardModal award={buying} campaignTitle={campaign.title} onClose={() => setBuying(null)} />
      <BidModal award={bidding} campaignTitle={campaign.title} onClose={() => setBidding(null)} />

      <VoteModal
        open={!!voting}
        onClose={closeVote}
        candidate={voting?.candidate || null}
        postTitle={voting?.post.title || ""}
        campaignTitle={campaign.title}
        campaignId={campaign.id}
        price={price}
      />
    </>
  );
}

function Chip({ icon, children, highlight }: { icon: React.ReactNode; children: React.ReactNode; highlight?: boolean }) {
  return (
    <span
      className={`num inline-flex items-center gap-1.5 rounded-full border-2 px-3.5 py-1.5 text-sm font-bold ${
        highlight ? "rotate-[-1.5deg] border-ink bg-brand text-ink shadow-[2px_2px_0_0_#0D0D0D]" : "border-ink bg-white text-ink"
      }`}
    >
      {icon}
      {children}
    </span>
  );
}

function PostSection({
  post,
  isActive,
  onVote,
  onShare,
}: {
  post: Post;
  isActive: boolean;
  onVote: (c: Candidate) => void;
  onShare: (c: Candidate) => void;
}) {
  const ranked = [...post.candidates].sort((a, b) => b.vote_count - a.vote_count);
  const total = ranked.reduce((s, c) => s + c.vote_count, 0);

  return (
    <section id={`post-${post.id}`} className="scroll-mt-36">
      <h2 className="h2">{post.title}</h2>
      {post.description && <p className="mt-2 text-muted">{post.description}</p>}

      {ranked.length === 0 ? (
        <p className="mt-6 rounded-2xl border-2 border-dashed border-ink/40 bg-white px-6 py-10 text-center font-semibold text-muted">
          No candidates in this position yet.
        </p>
      ) : (
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {ranked.map((c, i) => (
            <CandidateCard
              key={c.id}
              c={c}
              rank={i + 1}
              share={total ? (c.vote_count / total) * 100 : 0}
              isActive={isActive}
              onVote={() => onVote(c)}
              onShare={() => onShare(c)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function CandidateCard({
  c,
  rank,
  share,
  isActive,
  onVote,
  onShare,
}: {
  c: Candidate;
  rank: number;
  share: number;
  isActive: boolean;
  onVote: () => void;
  onShare: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const leader = rank === 1 && c.vote_count > 0;

  return (
    <article id={`cand-${c.id}`} className="card card-hover flex scroll-mt-40 flex-col p-4">
      <div className="relative">
        <Avatar name={c.name} src={c.image_url} seed={c.id} className="aspect-square w-full rounded-2xl border-2 border-ink text-6xl" />
        <span
          className={`num absolute left-3 top-3 inline-flex items-center gap-1 rounded-full border-2 border-ink px-2.5 py-0.5 text-sm font-extrabold shadow-[2px_2px_0_0_#0D0D0D] ${
            leader ? "-rotate-6 bg-gold text-ink" : "bg-white text-ink"
          }`}
        >
          {leader && <Crown className="h-4 w-4 fill-ink" />}#{rank}
        </span>
      </div>
      <div className="flex flex-1 flex-col px-1 pt-4">
        <h3 className="h3">{c.name}</h3>
        {c.bio && (
          <div className="mt-1.5 text-sm font-medium text-muted">
            <p className={expanded ? "" : "line-clamp-3"}>{c.bio}</p>
            {c.bio.length > 140 && (
              <button onClick={() => setExpanded(!expanded)} className="mt-1 font-bold text-grape hover:underline">
                {expanded ? "Show less" : "Read more"}
              </button>
            )}
          </div>
        )}
        <div className="mt-auto pt-5">
          <p className="num">
            <span className="text-4xl font-extrabold">
              <CountUp value={c.vote_count} />
            </span>{" "}
            <span className="font-semibold text-muted">votes</span>
          </p>
          <ProgressBar value={share} className="mt-2 h-3" color={leader ? "bg-gold" : "bg-brand"} />
          <div className="mt-4 flex gap-2">
            <button className="btn btn-primary flex-1" onClick={onVote} disabled={!isActive}>
              {isActive ? `Vote for ${firstName(c.name)}` : "Voting closed"}
            </button>
            <button
              className="btn btn-pink w-12 shrink-0 px-0"
              onClick={onShare}
              aria-label={`Share a link to vote for ${c.name}`}
              title={`Share a link to vote for ${firstName(c.name)}`}
            >
              <Link2 className="h-5 w-5" strokeWidth={2.5} />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

function AwardsGrid({
  awards,
  isActive,
  onBuy,
  onBid,
  onExpire,
}: {
  awards: Award[];
  isActive: boolean;
  onBuy: (a: Award) => void;
  onBid: (a: Award) => void;
  onExpire: () => void;
}) {
  const now = useNow(1000);
  const sorted = [...awards].sort((a, b) => a.sort_order - b.sort_order);

  // When a hold runs out, refresh so the award shows as available again.
  const nextExpiry = sorted
    .filter((a) => a.status === "reserved" && a.reserved_until)
    .map((a) => new Date(a.reserved_until!).getTime())
    .sort((a, b) => a - b)[0];
  useEffect(() => {
    if (!nextExpiry) return;
    const t = setTimeout(onExpire, Math.max(0, nextExpiry - Date.now()) + 1500);
    return () => clearTimeout(t);
  }, [nextExpiry, onExpire]);

  if (!sorted.length) {
    return <EmptyState icon={<Trophy className="h-6 w-6" />} title="The organizer is still adding awards. Check back soon." />;
  }

  return (
    <section>
      <h2 className="h2">Awards up for grabs</h2>
      <p className="mt-2 font-medium text-muted">
        Pay for an award and it&apos;s yours. The first confirmed payment wins.
        {sorted.some((a) => a.is_bidding) && " Awards marked BIDDING go to the highest bidder when the campaign ends."}
      </p>
      <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {sorted.map((a) => {
          if (a.is_bidding && a.status !== "won") return <BiddingCard key={a.id} a={a} isActive={isActive} onBid={onBid} />;
          const won = a.status === "won";
          const reserved = a.status === "reserved";
          const left = reserved && a.reserved_until ? countdown(a.reserved_until, now) : null;
          return (
            <article key={a.id} className={`card flex flex-col p-5 ${won ? "bg-gold" : "card-hover"}`}>
              <div className="flex items-start justify-between gap-3">
                <span className={`flex h-14 w-14 -rotate-6 items-center justify-center rounded-2xl border-2 border-ink ${won ? "bg-white" : "bg-gold"} shadow-pop`}>
                  <Trophy className="h-7 w-7" />
                </span>
                {won ? (
                  <span className="rounded-full border-2 border-ink bg-ink px-2.5 py-0.5 font-display text-[11px] font-extrabold tracking-wider text-gold">
                    WON
                  </span>
                ) : reserved ? (
                  <span className="rounded-full border-2 border-ink bg-white px-2.5 py-0.5 font-display text-[11px] font-extrabold tracking-wider">
                    ON HOLD
                  </span>
                ) : (
                  <span className="rounded-full border-2 border-ink bg-brand px-2.5 py-0.5 font-display text-[11px] font-extrabold tracking-wider">
                    AVAILABLE
                  </span>
                )}
              </div>
              <h3 className="h3 mt-5">{a.title}</h3>
              {a.description && <p className="mt-1.5 text-sm font-medium text-muted">{a.description}</p>}

              <div className="mt-auto pt-6">
                {won ? (
                  <div className="rounded-2xl border-2 border-ink bg-white p-4">
                    <p className="text-xs font-bold uppercase tracking-wide text-muted">Winner</p>
                    <p className="flex items-center gap-2 font-display text-2xl font-extrabold">
                      <Crown className="h-5 w-5 fill-gold" /> {a.winner_name}
                    </p>
                  </div>
                ) : (
                  <>
                    <p className="num text-3xl font-extrabold">{naira(a.price_naira)}</p>
                    {reserved ? (
                      <p className="mt-3 rounded-xl bg-paper px-3 py-2 text-sm font-semibold">
                        Someone is paying for this award.{left ? ` If they don't finish, it opens again in ${left}.` : ""}
                      </p>
                    ) : (
                      <button className="btn btn-primary mt-4 w-full" onClick={() => onBuy(a)} disabled={!isActive}>
                        {isActive ? "Buy this award" : "Not on sale"}
                      </button>
                    )}
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

/* ── An award sold by bidding ─────────────────────────────────────────── */
function BiddingCard({ a, isActive, onBid }: { a: Award; isActive: boolean; onBid: (a: Award) => void }) {
  const [mine, setMine] = useState<string | null>(null);
  useEffect(() => setMine(myBidOn(a.id)), [a.id]);
  const open = a.bid_state === "open";
  const closedText: Record<string, string> = {
    awaiting_payment: "Bidding closed. Waiting for the winning bidder to pay.",
    awaiting_creator: "Bidding closed. The organizer is deciding what happens next.",
    void: "This award wasn't sold.",
    unsold: "Bidding closed with no bids.",
  };

  return (
    <article className="card card-hover flex flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <span className="flex h-14 w-14 -rotate-6 items-center justify-center rounded-2xl border-2 border-ink bg-gold shadow-pop">
          <Gavel className="h-7 w-7" />
        </span>
        <span className="rounded-full border-2 border-ink bg-sky px-2.5 py-0.5 font-display text-[11px] font-extrabold tracking-wider">
          {open ? "BIDDING" : "CLOSED"}
        </span>
      </div>
      <h3 className="h3 mt-5">{a.title}</h3>
      {a.description && <p className="mt-1.5 text-sm font-medium text-muted">{a.description}</p>}

      <div className="mt-auto pt-6">
        {a.highest_bid_naira != null ? (
          <>
            <p className="text-xs font-bold uppercase tracking-wide text-muted">Highest bid</p>
            <p className="num text-3xl font-extrabold">{naira(a.highest_bid_naira)}</p>
            <p className="mt-1 text-sm font-medium text-muted">
              {a.bid_count} {a.bid_count === 1 ? "bid" : "bids"}
              {a.leader_name ? ` · leading: ${a.leader_name}` : ""}
            </p>
          </>
        ) : (
          <>
            <p className="text-xs font-bold uppercase tracking-wide text-muted">Minimum bid</p>
            <p className="num text-3xl font-extrabold">{naira(a.price_naira)}</p>
            <p className="mt-1 text-sm font-medium text-muted">No bids yet</p>
          </>
        )}

        {!open && <p className="mt-3 rounded-xl bg-paper px-3 py-2 text-sm font-semibold">{closedText[a.bid_state || ""] || "Bidding closed."}</p>}

        {mine ? (
          <Link href={`/bid/${mine}`} className="btn btn-secondary mt-4 w-full">
            {open ? "See or raise my bid" : "See my bid"}
          </Link>
        ) : (
          open && (
            <button className="btn btn-primary mt-4 w-full" onClick={() => onBid(a)} disabled={!isActive}>
              {isActive ? "Place a bid" : "Bidding not open"}
            </button>
          )
        )}
      </div>
    </article>
  );
}

function CampaignSkeleton() {
  return (
    <>
      <div className="border-b-2 border-ink bg-grape py-14">
        <div className="container-x space-y-4">
          <div className="h-4 w-40 animate-pulse rounded bg-white/10" />
          <div className="h-12 w-2/3 animate-pulse rounded-lg bg-white/10" />
          <div className="h-5 w-1/2 animate-pulse rounded bg-white/10" />
        </div>
      </div>
      <div className="container-x grid gap-6 py-12 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="card space-y-4 p-4">
            <div className="skeleton aspect-square w-full rounded-2xl" />
            <div className="skeleton h-6 w-1/2" />
            <div className="skeleton h-12 w-full rounded-xl" />
          </div>
        ))}
      </div>
    </>
  );
}