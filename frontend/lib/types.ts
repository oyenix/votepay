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
  status: "available" | "reserved" | "won";
  winner_name: string | null;
  won_at: string | null;
  reserved_until: string | null;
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