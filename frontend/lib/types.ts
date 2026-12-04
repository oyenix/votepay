// File: frontend/lib/types.ts
export type CampaignStatus = "draft" | "active" | "paused" | "ended";
export type CampaignRole = "owner" | "admin";
export type CampaignType = "voting" | "awards";
export type Money = string | number;

export interface Me {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  is_active: boolean;
  /** True for the VotePay owner (backend PLATFORM_ADMIN_EMAILS) */
  is_platform_admin?: boolean;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

export interface Campaign {
  id: string;
  organizer_id: string;
  title: string;
  description: string | null;
  vote_price_kobo: number;
  vote_price_naira: Money;
  campaign_type: CampaignType;
  cover_image_url: string | null;
  status: CampaignStatus;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
  updated_at: string;
  /** Only on /campaigns/mine */
  role?: CampaignRole | null;
}

export interface Candidate {
  id: string;
  post_id: string;
  campaign_id: string;
  name: string;
  bio: string | null;
  image_url: string | null;
  vote_count: number;
  created_at: string;
}

export interface Post {
  id: string;
  campaign_id: string;
  title: string;
  description: string | null;
  sort_order: number;
  created_at: string;
  candidates: Candidate[];
}

export interface Earnings {
  total_collected_naira: Money;
  platform_earned_naira: Money;
  organizer_earned_naira: Money;
  organizer_withdrawn_naira: Money;
  available_to_withdraw_naira: Money;
}

export interface Award {
  id: string;
  campaign_id: string;
  title: string;
  description: string | null;
  price_naira: Money;
  sort_order: number;
  status: "available" | "reserved" | "won" | "bidding";
  winner_name: string | null;
  won_at: string | null;
  reserved_until: string | null;
  created_at: string;
  /** Bidding awards: price_naira is the minimum bid. */
  is_bidding?: boolean;
  bid_state?: BidState;
  bid_count?: number;
  highest_bid_naira?: Money | null;
  /** Name the top bidder wants on the award */
  leader_name?: string | null;
  /** Deadline for the bidder who must pay now */
  pay_by?: string | null;
  runner_up_name?: string | null;
  runner_up_naira?: Money | null;
  /** The logged-in member's own bid on this award, if any */
  my_bid_id?: string | null;
}

export type BidState = "open" | "awaiting_payment" | "awaiting_creator" | "sold" | "void" | "unsold";

export interface BidCreateResponse {
  bid_id: string;
  payment_link: string;
  deposit_naira: Money;
  amount_naira: Money;
}

export interface Bid {
  id: string;
  award_id: string;
  award_title: string;
  campaign_id: string;
  campaign_title: string;
  bidder_name: string;
  winner_name: string;
  amount_naira: Money;
  deposit_naira: Money;
  balance_naira: Money;
  deposit_status: "pending" | "paid" | "refunding" | "refunded" | "refund_failed" | "forfeited" | "applied" | "failed";
  balance_status: "none" | "pending" | "paid" | "refunded";
  award_state: BidState;
  highest_naira: Money | null;
  min_next_naira: Money;
  is_leading: boolean;
  must_pay: boolean;
  pay_by: string | null;
  bidding_ends_at: string | null;
  note: string | null;
  created_at: string;
}

/** An award the logged-in member bought at a fixed price */
export interface MyAwardPurchase {
  tx_ref: string;
  award_title: string;
  campaign_id: string;
  campaign_title: string;
  winner_name: string;
  amount_naira: Money;
  status: TxStatus;
  note: string | null;
  created_at: string;
}

export interface BidPayResponse {
  payment_link: string;
  balance_naira: Money;
}

export interface BidAdmin {
  id: string;
  bidder_name: string;
  bidder_email: string;
  bidder_phone: string | null;
  winner_name: string;
  amount_naira: Money;
  deposit_naira: Money;
  deposit_status: Bid["deposit_status"];
  balance_status: Bid["balance_status"];
  created_at: string;
}

export interface AwardBuyResponse {
  tx_ref: string;
  payment_link: string;
  amount_naira: Money;
  award_id: string;
  campaign_id: string;
  reserved_until: string;
}

export interface AwardPurchaseStatus {
  tx_ref: string;
  status: TxStatus;
  award_title: string;
  winner_name: string;
  amount_naira: Money;
  campaign_id: string;
  note: string | null;
}

export interface CampaignDetail extends Campaign {
  posts: Post[];
  awards: Award[];
  earnings: Earnings | null;
  /** Your role on this campaign; null for visitors */
  my_role: CampaignRole | null;
}

export interface TeamAdmin {
  id: string;
  email: string;
  full_name: string | null;
  joined: boolean;
  status: "pending" | "accepted" | "declined";
  created_at: string;
}

export interface Invite {
  id: string;
  campaign_id: string;
  campaign_title: string;
  campaign_type: CampaignType;
  invited_by: string;
  created_at: string;
}

export type ActivityKind = "vote" | "award" | "status" | "content" | "team" | "withdrawal" | "settings";

export interface Notification {
  id: string;
  campaign_id: string;
  campaign_title: string;
  kind: ActivityKind;
  message: string;
  amount_naira: Money | null;
  created_at: string;
  unread: boolean;
}

export interface NotificationsResponse {
  unread_count: number;
  items: Notification[];
}

export interface Team {
  owner_name: string;
  owner_email: string;
  admins: TeamAdmin[];
}

export interface CandidateResult {
  candidate_id: string;
  candidate_name: string;
  vote_count: number;
  percentage: number;
}

export interface PostResult {
  post_id: string;
  post_title: string;
  total_votes: number;
  candidates: CandidateResult[];
}

export interface CampaignResults {
  campaign_id: string;
  campaign_title: string;
  posts: PostResult[];
}

export interface VoteInitiateResponse {
  tx_ref: string;
  payment_link: string;
  amount_naira: Money;
  vote_quantity: number;
  candidate_id: string;
  campaign_id: string;
}

export type TxStatus = "pending" | "successful" | "failed" | "refunded";

export interface TransactionStatus {
  tx_ref: string;
  status: TxStatus;
  vote_quantity: number;
  candidate_id: string;
  campaign_id: string;
  amount_naira: Money;
}