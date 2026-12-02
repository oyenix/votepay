// File: frontend/app/(public)/c/[campaignId]/page.tsx
// Server wrapper for the public campaign page. It only exists to build the
// link preview (title, text and picture) that WhatsApp, X, Facebook, Telegram
// etc. show when someone shares a campaign or candidate link.
//
//   /c/<campaignId>                  → campaign cover image
//   /c/<campaignId>?vote=<candidate> → that candidate's photo
//
// The page itself is rendered by CampaignView (client component).
import type { Metadata } from "next";
import { API_URL } from "@/lib/api";
import type { Candidate, CampaignDetail } from "@/lib/types";
import CampaignView from "./CampaignView";

type Props = {
  params: Promise<{ campaignId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function loadCampaign(id: string): Promise<CampaignDetail | null> {
  try {
    const res = await fetch(`${API_URL}/campaigns/${encodeURIComponent(id)}`, { next: { revalidate: 60 } });
    return res.ok ? ((await res.json()) as CampaignDetail) : null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { campaignId } = await params;
  const sp = await searchParams;
  const voteFor = typeof sp.vote === "string" ? sp.vote : undefined;

  const campaign = await loadCampaign(campaignId);
  if (!campaign) return { title: "VotePay" };

  let candidate: Candidate | undefined;
  if (voteFor) {
    for (const post of campaign.posts) {
      candidate = post.candidates.find((c) => c.id === voteFor);
      if (candidate) break;
    }
  }

  const price = Number(campaign.vote_price_naira).toLocaleString("en-NG", { minimumFractionDigits: 0 });
  const title = candidate ? `Vote for ${candidate.name} · ${campaign.title}` : campaign.title;
  const description = candidate
    ? `Support ${candidate.name} in ${campaign.title}. Tap to vote on VotePay — ₦${price} per vote.`
    : campaign.description?.slice(0, 200) ||
      (campaign.campaign_type === "awards"
        ? `Buy an award in ${campaign.title} on VotePay. First to pay wins.`
        : `Vote in ${campaign.title} on VotePay — ₦${price} per vote.`);

  // Candidate link → candidate photo (fall back to the cover).
  // Campaign link  → cover image (fall back to the VotePay logo).
  const image = (candidate && candidate.image_url) || campaign.cover_image_url || "/logo.png";
  const big = image !== "/logo.png";
  const url = `/c/${campaignId}${candidate ? `?vote=${candidate.id}` : ""}`;

  return {
    title: `${title} · VotePay`,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      siteName: "VotePay",
      url,
      title,
      description,
      images: [{ url: image, alt: candidate ? candidate.name : campaign.title }],
    },
    twitter: {
      card: big ? "summary_large_image" : "summary",
      title,
      description,
      images: [image],
    },
  };
}

export default function CampaignPage() {
  return <CampaignView />;
}