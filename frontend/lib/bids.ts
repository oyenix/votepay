// File: frontend/lib/bids.ts
// Bidders don't have accounts. Each bid has a private key, kept in this
// browser and in the bidder's private link (/bid/<id>#k=<key>).

const STORE = "votepay_bids";

type Saved = Record<string, { key: string; award_id: string; campaign_id: string }>;

function read(): Saved {
  try {
    return JSON.parse(localStorage.getItem(STORE) || "{}");
  } catch {
    return {};
  }
}

export function saveBid(bidId: string, key: string, awardId: string, campaignId: string) {
  try {
    localStorage.setItem(STORE, JSON.stringify({ ...read(), [bidId]: { key, award_id: awardId, campaign_id: campaignId } }));
  } catch {}
}

export function bidKey(bidId: string): string | null {
  return read()[bidId]?.key ?? null;
}

/** The bid this browser made on an award, if any (newest wins). */
export function myBidOn(awardId: string): string | null {
  const ids = Object.entries(read()).filter(([, v]) => v.award_id === awardId);
  return ids.length ? ids[ids.length - 1][0] : null;
}

export function privateBidLink(bidId: string, key: string): string {
  return `${window.location.origin}/bid/${bidId}#k=${encodeURIComponent(key)}`;
}