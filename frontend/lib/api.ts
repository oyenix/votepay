// File: frontend/lib/api.ts
import type { Campaign, CampaignDetail, CampaignResults } from "./types";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");
const TOKEN_KEY = "votepay_token";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string) {
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {}
}

export function clearToken() {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {}
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface ApiOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  /** Page requires login: on 401, clear the token and send the user to /login. */
  auth?: boolean;
}

export async function api<T>(path: string, opts: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method: opts.method || "GET",
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Network error. Check your connection and try again.");
  }

  if (!res.ok) {
    let message = "Something went wrong. Please try again.";
    try {
      const data = await res.json();
      if (typeof data.detail === "string") message = data.detail;
      else if (Array.isArray(data.detail) && data.detail[0]?.msg) {
        message = String(data.detail[0].msg).replace(/^Value error,\s*/i, "");
      }
    } catch {}

    if (res.status === 401 && token) {
      clearToken();
      if (opts.auth && typeof window !== "undefined") {
        window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
      }
    }
    throw new ApiError(res.status, message);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/**
 * Load a campaign for the public page.
 * If GET /campaigns/{id} rejects anonymous visitors (401/403), rebuild the
 * page from the public list + results endpoints so voters can still vote.
 */
export async function getPublicCampaign(id: string): Promise<CampaignDetail> {
  try {
    return await api<CampaignDetail>(`/campaigns/${id}`);
  } catch (err) {
    if (!(err instanceof ApiError) || (err.status !== 401 && err.status !== 403)) throw err;

    const [list, results] = await Promise.all([
      api<Campaign[]>(`/campaigns?limit=200`),
      api<CampaignResults>(`/campaigns/${id}/results`),
    ]);
    const meta = list.find((c) => c.id === id);
    if (!meta) throw new ApiError(404, "Campaign not found");

    return {
      ...meta,
      earnings: null,
      my_role: null,
      awards: [],
      posts: results.posts.map((p, i) => ({
        id: p.post_id,
        campaign_id: id,
        title: p.post_title,
        description: null,
        sort_order: i,
        created_at: meta.created_at,
        candidates: p.candidates.map((c) => ({
          id: c.candidate_id,
          post_id: p.post_id,
          campaign_id: id,
          name: c.candidate_name,
          bio: null,
          image_url: null,
          vote_count: c.vote_count,
          created_at: meta.created_at,
        })),
      })),
    };
  }
}