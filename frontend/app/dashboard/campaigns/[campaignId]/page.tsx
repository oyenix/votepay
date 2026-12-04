// File: frontend/app/dashboard/campaigns/[campaignId]/page.tsx
"use client";

import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  Copy,
  Crown,
  ExternalLink,
  Gavel,
  ImagePlus,
  Link2,
  LogOut,
  Lock,
  Mail,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Trophy,
  Upload,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ResultsList, ResultsSkeleton, useResults } from "@/components/ResultsView";
import { ImagePicker } from "@/components/ImagePicker";
import { useToast } from "@/components/Toast";
import { Avatar, ConfirmDialog, EmptyState, Field, Modal, Spinner, StatusBadge } from "@/components/ui";
import { API_URL, ApiError, api, getToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtNumber, fromLocalInput, naira, nairaWhole, toLocalInput } from "@/lib/format";
import { useFetch, useTitle } from "@/lib/hooks";
import type { Award, BidAdmin, Campaign, CampaignDetail, CampaignStatus, Candidate, Post, Team } from "@/lib/types";

type Tab = "overview" | "candidates" | "awards" | "results" | "team" | "settings";
const VOTING_TABS: { key: Tab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "candidates", label: "Positions & candidates" },
  { key: "results", label: "Results" },
  { key: "team", label: "Team" },
  { key: "settings", label: "Settings" },
];
const AWARD_TABS: { key: Tab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "awards", label: "Awards" },
  { key: "team", label: "Team" },
  { key: "settings", label: "Settings" },
];

export default function ManageCampaignPage() {
  return (
    <Suspense fallback={<ManageSkeleton />}>
      <Manage />
    </Suspense>
  );
}

function Manage() {
  const { campaignId } = useParams<{ campaignId: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();

  const { data: campaign, error, loading, refresh, setData } = useFetch<CampaignDetail>(
    () => api<CampaignDetail>(`/campaigns/${campaignId}`, { auth: true }),
    [campaignId]
  );
  useTitle(campaign ? `${campaign.title} · Dashboard · VotePay` : null);

  const [statusBusy, setStatusBusy] = useState(false);

  const setTab = (t: Tab) => router.replace(`/dashboard/campaigns/${campaignId}?tab=${t}`, { scroll: false });

  if (loading) return <ManageSkeleton />;

  if (error || !campaign) {
    return (
      <EmptyState
        icon={<AlertTriangle className="h-6 w-6" />}
        title={error instanceof ApiError && error.status === 404 ? "Campaign not found" : "We couldn't load this campaign."}
        action={
          <Link href="/dashboard" className="btn btn-primary">
            Back to dashboard
          </Link>
        }
      />
    );
  }

  if (!campaign.my_role) {
    return (
      <EmptyState
        icon={<ShieldAlert className="h-6 w-6" />}
        title="You don't have access to this campaign."
        action={
          <Link href="/dashboard" className="btn btn-primary">
            Back to dashboard
          </Link>
        }
      />
    );
  }

  const isOwner = campaign.my_role === "owner";
  const isAwards = campaign.campaign_type === "awards";
  const TABS = isAwards ? AWARD_TABS : VOTING_TABS;
  const tab = (TABS.find((t) => t.key === params.get("tab"))?.key || "overview") as Tab;
  const publicUrl = typeof window !== "undefined" ? `${window.location.origin}/c/${campaign.id}` : `/c/${campaign.id}`;
  const candidateCount = campaign.posts.reduce((s, p) => s + p.candidates.length, 0);

  async function changeStatus(status: CampaignStatus, message: string) {
    setStatusBusy(true);
    try {
      const updated = await api<Campaign>(`/campaigns/${campaignId}`, { method: "PUT", auth: true, body: { status } });
      setData({ ...campaign!, ...updated });
      toast(message);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setStatusBusy(false);
    }
  }

  return (
    <>
      <Link href="/dashboard" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> All campaigns
      </Link>

      {/* ── Header ───────────────────────────────────────────────── */}
      <div className="mt-4 flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="h2 break-words">{campaign.title}</h1>
            <StatusBadge status={campaign.status} />
            {!isOwner && (
              <span className="rounded-full border-2 border-ink bg-grape px-2.5 py-0.5 font-display text-[11px] font-extrabold tracking-wider text-white shadow-[2px_2px_0_0_#0D0D0D]">
                ADMIN
              </span>
            )}
          </div>
          <div className="mt-4 flex max-w-xl items-center gap-2">
            <input readOnly aria-label="Public link" value={publicUrl} className="input h-11 flex-1 bg-paper text-sm text-muted" onFocus={(e) => e.target.select()} />
            <button
              className="btn btn-secondary btn-sm h-11"
              onClick={() => navigator.clipboard?.writeText(publicUrl).then(() => toast("Link copied"))}
            >
              <Copy className="h-4 w-4" /> Copy link
            </button>
            <Link href={`/c/${campaign.id}`} target="_blank" aria-label="Open" title="Open" className="btn btn-ghost btn-sm h-11 px-3">
              <ExternalLink className="h-4 w-4" />
            </Link>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap gap-2">
          {campaign.status === "active" && (
            <button className="btn btn-secondary" disabled={statusBusy} onClick={() => changeStatus("paused", isAwards ? "Award sales paused" : "Voting paused")}>
              {statusBusy && <Spinner className="h-4 w-4" />} {isAwards ? "Pause sales" : "Pause voting"}
            </button>
          )}
          {campaign.status === "paused" && (
            <button className="btn btn-primary" disabled={statusBusy} onClick={() => changeStatus("active", isAwards ? "Award sales resumed" : "Voting resumed")}>
              {statusBusy && <Spinner className="h-4 w-4" />} {isAwards ? "Resume sales" : "Resume voting"}
            </button>
          )}
          {campaign.status === "ended" && (
            <button className="btn btn-secondary" disabled>
              Campaign ended
            </button>
          )}
        </div>
      </div>

      {/* ── Schedule: start and end time open and close the campaign ── */}
      {campaign.status !== "ended" && (
        <p className="mt-5 text-sm font-medium text-muted">
          {campaign.starts_at && campaign.ends_at ? (
            <>
              {campaign.status === "draft" ? "Opens" : "Opened"} {new Date(campaign.starts_at).toLocaleString()} · Closes{" "}
              {new Date(campaign.ends_at).toLocaleString()}.{" "}
            </>
          ) : (
            "Set a start and end time in Settings so the campaign can open and close. "
          )}
          <button className="font-semibold text-ink underline underline-offset-2" onClick={() => setTab("settings")}>
            Change dates
          </button>
        </p>
      )}

      {campaign.status === "draft" && (isAwards ? campaign.awards.length === 0 : candidateCount === 0) && (
        <div className="mt-5 flex items-start gap-3 rounded-2xl border border-warn/30 bg-amber-50 p-4 text-sm font-medium text-amber-800">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          {isAwards ? "Add at least one award before the start time." : "Add at least one position and candidate before the start time."}
        </div>
      )}

      {/* ── Tabs ─────────────────────────────────────────────────── */}
      <div className="no-scrollbar mt-8 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`-mb-px whitespace-nowrap border-b-2 px-4 py-3 text-sm font-semibold transition-colors ${
              tab === t.key ? "border-brand text-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-8">
        {tab === "overview" && <OverviewTab campaign={campaign} />}
        {tab === "candidates" && <CandidatesTab campaign={campaign} onChanged={refresh} />}
        {tab === "awards" && <AwardsTab campaign={campaign} onChanged={refresh} />}
        {tab === "results" && <ResultsTab campaignId={campaign.id} />}
        {tab === "team" && <TeamTab campaign={campaign} myEmail={user?.email ?? ""} />}
        {tab === "settings" && <SettingsTab campaign={campaign} onSaved={(c) => setData({ ...campaign, ...c })} />}
      </div>

    </>
  );
}

/* ── Overview ──────────────────────────────────────────────────────────── */
function OverviewTab({ campaign }: { campaign: CampaignDetail }) {
  const e = campaign.earnings;
  const totalVotes = campaign.posts.reduce((s, p) => s + p.candidates.reduce((x, c) => x + c.vote_count, 0), 0);
  const candidates = campaign.posts.reduce((s, p) => s + p.candidates.length, 0);
  const isAwards = campaign.campaign_type === "awards";
  const wonAwards = campaign.awards.filter((a) => a.status === "won");

  const cards = [
    { label: "Total collected", value: e?.total_collected_naira },
    { label: "Your earnings", value: e?.organizer_earned_naira, sub: "90% of collections" },
    { label: "Platform fee", value: e?.platform_earned_naira, sub: "10%" },
  ];

  return (
    <div className="space-y-8">
      {campaign.my_role === "owner" ? (
        <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="card p-5">
            <p className="text-sm text-muted">{c.label}</p>
            <p className="num mt-1 text-2xl font-bold md:text-3xl">{nairaWhole(c.value)}</p>
            {c.sub && <p className="mt-1 text-xs text-muted">{c.sub}</p>}
          </div>
        ))}
        <div className="card bg-brand p-5 text-ink">
          <p className="flex items-center gap-1.5 text-sm font-medium text-ink/75">
            <Wallet className="h-4 w-4" /> Available to withdraw
          </p>
          <p className="num mt-1 text-2xl font-bold md:text-3xl">{nairaWhole(e?.available_to_withdraw_naira)}</p>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Link href={`/dashboard/campaigns/${campaign.id}/withdraw`} className="btn btn-primary">
          <Wallet className="h-5 w-5" /> Withdraw funds
        </Link>
        <span className="text-sm text-muted">Send your earnings to any Nigerian bank account.</span>
      </div>
        </>
      ) : (
        <div className="flex items-start gap-3 rounded-2xl border-2 border-ink bg-grape-tint p-4 font-medium">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
          <p>
            You&apos;re an admin on this campaign. You can manage positions, candidates, settings and voting status.
            Only the campaign creator can see earnings and withdraw.
          </p>
        </div>
      )}

      <div className="grid grid-cols-3 gap-4">
        {(isAwards
          ? [
              { label: "Awards", value: campaign.awards.length },
              { label: "Sold", value: wonAwards.length },
              { label: "Still available", value: campaign.awards.length - wonAwards.length },
            ]
          : [
              { label: "Positions", value: campaign.posts.length },
              { label: "Candidates", value: candidates },
              { label: "Total votes", value: totalVotes },
            ]
        ).map((s) => (
          <div key={s.label} className="card p-5 text-center">
            <p className="num text-2xl font-bold md:text-3xl">{fmtNumber(s.value)}</p>
            <p className="mt-1 text-sm text-muted">{s.label}</p>
          </div>
        ))}
      </div>

      {isAwards && wonAwards.length > 0 && (
        <div className="card p-6">
          <h2 className="h3">Winners</h2>
          <ul className="mt-4 divide-y divide-line">
            {wonAwards.map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-gold">
                  <Trophy className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted">{a.title}</p>
                  <p className="truncate font-semibold">{a.winner_name}</p>
                </div>
                <span className="num text-sm font-semibold">{naira(a.price_naira)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {!isAwards && campaign.posts.length > 0 && (
        <div className="card p-6">
          <h2 className="h3">Leaders</h2>
          <ul className="mt-4 divide-y divide-line">
            {[...campaign.posts]
              .sort((a, b) => a.sort_order - b.sort_order)
              .map((p) => {
                const top = [...p.candidates].sort((a, b) => b.vote_count - a.vote_count)[0];
                return (
                  <li key={p.id} className="flex items-center gap-3 py-3">
                    {top ? (
                      <Avatar name={top.name} src={top.image_url} seed={top.id} className="h-10 w-10 rounded-full text-xs" />
                    ) : (
                      <div className="h-10 w-10 rounded-full bg-paper" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-muted">{p.title}</p>
                      <p className="flex items-center gap-1.5 truncate font-semibold">
                        {top ? top.name : "No candidates yet"}
                        {top && top.vote_count > 0 && <Crown className="h-4 w-4 text-gold" />}
                      </p>
                    </div>
                    {top && <span className="num text-sm font-semibold">{fmtNumber(top.vote_count)} votes</span>}
                  </li>
                );
              })}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ── Positions & candidates ───────────────────────────────────────────── */
function CandidatesTab({ campaign, onChanged }: { campaign: CampaignDetail; onChanged: () => void }) {
  const toast = useToast();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", sort_order: "0" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [addTo, setAddTo] = useState<Post | null>(null);

  const posts = [...campaign.posts].sort((a, b) => a.sort_order - b.sort_order);

  async function savePosition(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const t = form.title.trim();
    if (t.length < 2) errs.title = "Title must be at least 2 characters.";
    else if (t.length > 200) errs.title = "Title must be 200 characters or fewer.";
    if (form.description.length > 500) errs.description = "Description must be 500 characters or fewer.";
    const order = Number(form.sort_order);
    if (!Number.isInteger(order) || order < 0) errs.sort_order = "Use a whole number, 0 or higher.";
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setSaving(true);
    try {
      await api(`/campaigns/${campaign.id}/posts`, {
        method: "POST",
        auth: true,
        body: { title: t, description: form.description.trim() || null, sort_order: order },
      });
      toast("Position added");
      setForm({ title: "", description: "", sort_order: String(posts.length) });
      setShowForm(false);
      onChanged();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="h3">Positions</h2>
        {!showForm && (
          <button
            className="btn btn-primary btn-sm"
            onClick={() => {
              setForm({ title: "", description: "", sort_order: String(posts.length) });
              setErrors({});
              setShowForm(true);
            }}
          >
            <Plus className="h-4 w-4" /> Add position
          </button>
        )}
      </div>

      {showForm && (
        <form onSubmit={savePosition} noValidate className="card animate-pop space-y-5 border-brand/40 p-6">
          <Field label="Position title" htmlFor="post-title" error={errors.title}>
            <input
              id="post-title"
              autoFocus
              className={`input ${errors.title ? "input-error" : ""}`}
              placeholder="e.g. Most Beautiful Girl"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </Field>
          <Field label="Description (optional)" htmlFor="post-desc" error={errors.description}>
            <input
              id="post-desc"
              maxLength={500}
              className={`input ${errors.description ? "input-error" : ""}`}
              placeholder="Short note about this position"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </Field>
          <Field label="Display order" htmlFor="post-order" error={errors.sort_order} helper="Lower numbers show first.">
            <input
              id="post-order"
              type="number"
              min={0}
              step={1}
              className={`input num max-w-[160px] ${errors.sort_order ? "input-error" : ""}`}
              value={form.sort_order}
              onChange={(e) => setForm({ ...form, sort_order: e.target.value })}
            />
          </Field>
          <div className="flex justify-end gap-3">
            <button type="button" className="btn btn-secondary" onClick={() => setShowForm(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving && <Spinner className="h-4 w-4" />} Save position
            </button>
          </div>
        </form>
      )}

      {posts.length === 0 && !showForm ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No positions yet"
          text='Positions are the categories people vote in — like "Best Dressed" or "Head Boy".'
          action={
            <button className="btn btn-primary" onClick={() => setShowForm(true)}>
              Add your first position
            </button>
          }
        />
      ) : (
        <div className="space-y-4">
          {posts.map((p) => (
            <PositionCard key={p.id} post={p} onAdd={() => setAddTo(p)} />
          ))}
        </div>
      )}

      <p className="flex items-start gap-2 text-sm text-muted">
        <Lock className="mt-0.5 h-4 w-4 shrink-0" />
        Positions and candidates can&apos;t be edited or removed after they&apos;re added, so double-check names before saving.
      </p>

      <AddCandidateModal
        post={addTo}
        onClose={() => setAddTo(null)}
        onAdded={() => {
          setAddTo(null);
          onChanged();
        }}
      />
    </div>
  );
}

function PositionCard({ post, onAdd }: { post: Post; onAdd: () => void }) {
  const [open, setOpen] = useState(true);
  const sorted = [...post.candidates].sort((a, b) => b.vote_count - a.vote_count);

  return (
    <div className="card overflow-hidden">
      <div className="flex items-start gap-3 p-5">
        <button
          aria-label={open ? "Collapse position" : "Expand position"}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="mt-0.5 rounded-lg p-1 text-muted hover:bg-paper hover:text-ink"
        >
          <ChevronDown className={`h-5 w-5 transition-transform ${open ? "" : "-rotate-90"}`} />
        </button>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-lg font-semibold">{post.title}</h3>
          {post.description && <p className="text-sm text-muted">{post.description}</p>}
          <p className="mt-1 text-xs font-medium text-muted">
            {post.candidates.length} {post.candidates.length === 1 ? "candidate" : "candidates"}
          </p>
        </div>
        <button className="btn btn-secondary btn-sm shrink-0" onClick={onAdd}>
          <Plus className="h-4 w-4" /> Add candidate
        </button>
      </div>
      {open && (
        <div className="border-t border-line bg-paper/50 px-5">
          {sorted.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">No candidates in this position yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {sorted.map((c) => (
                <CandidateRow key={c.id} c={c} />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function CandidateRow({ c }: { c: Candidate }) {
  return (
    <li className="flex items-center gap-3 py-3">
      <Avatar name={c.name} src={c.image_url} seed={c.id} className="h-11 w-11 shrink-0 rounded-xl text-xs" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{c.name}</p>
        {c.bio && <p className="truncate text-sm text-muted">{c.bio}</p>}
      </div>
      <span className="num shrink-0 text-sm font-semibold">{fmtNumber(c.vote_count)} votes</span>
    </li>
  );
}

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

/** Upload a candidate photo; returns its public URL. */
async function uploadPhoto(file: File): Promise<string> {
  const body = new FormData();
  body.append("file", file);
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${API_URL}/uploads/image`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body,
    });
  } catch {
    throw new Error("Network error. Check your connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "The photo couldn't be uploaded.");
  return data.url as string;
}

function AddCandidateModal({ post, onClose, onAdded }: { post: Post | null; onClose: () => void; onAdded: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({ name: "", bio: "", image_url: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [photoMode, setPhotoMode] = useState<"upload" | "link">("upload");
  const [uploadedUrl, setUploadedUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (post) {
      setForm({ name: "", bio: "", image_url: "" });
      setErrors({});
      setSaving(false);
      setPhotoMode("upload");
      setUploadedUrl("");
      setUploadError("");
      setUploading(false);
    }
  }, [post]);

  useEffect(() => setImgFailed(false), [form.image_url]);

  if (!post) return null;

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setUploadError("");
    if (!PHOTO_TYPES.includes(file.type)) {
      setUploadError("Choose a JPG, PNG, WebP or GIF image.");
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setUploadError("That image is over 5 MB. Choose a smaller one.");
      return;
    }
    setUploading(true);
    try {
      setUploadedUrl(await uploadPhoto(file));
    } catch (err) {
      setUploadError((err as Error).message);
    } finally {
      setUploading(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const n = form.name.trim();
    if (n.length < 2) errs.name = "Name must be at least 2 characters.";
    else if (n.length > 160) errs.name = "Name must be 160 characters or fewer.";
    if (form.bio.length > 1000) errs.bio = "Bio must be 1000 characters or fewer.";
    const link = form.image_url.trim();
    if (photoMode === "link" && link) {
      try {
        const u = new URL(link);
        if (!/^https?:$/.test(u.protocol)) throw new Error();
      } catch {
        errs.image_url = "Enter a valid link starting with https://";
      }
      if (link.length > 2048) errs.image_url = "Link is too long.";
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;

    const imageUrl = photoMode === "upload" ? uploadedUrl : link;
    setSaving(true);
    try {
      await api(`/posts/${post!.id}/candidates`, {
        method: "POST",
        auth: true,
        body: { name: n, bio: form.bio.trim() || null, image_url: imageUrl || null },
      });
      toast("Candidate added");
      onAdded();
    } catch (err) {
      toast((err as Error).message, "error");
      setSaving(false);
    }
  }

  const link = form.image_url.trim();

  return (
    <Modal open={!!post} onClose={onClose} title={`Add a candidate to ${post.title}`}>
      <h2 className="h3 pr-8">Add a candidate to {post.title}</h2>
      <form onSubmit={submit} noValidate className="mt-6 space-y-5">
        <Field label="Candidate name" htmlFor="cand-name" error={errors.name}>
          <input
            id="cand-name"
            className={`input ${errors.name ? "input-error" : ""}`}
            placeholder="e.g. Adaeze Nwosu"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </Field>
        <Field
          label="Short bio (optional)"
          htmlFor="cand-bio"
          error={errors.bio}
          helper={<span className="num block text-right">{form.bio.length} / 1000</span>}
        >
          <textarea
            id="cand-bio"
            maxLength={1000}
            className={`input ${errors.bio ? "input-error" : ""}`}
            value={form.bio}
            onChange={(e) => setForm({ ...form, bio: e.target.value })}
          />
        </Field>

        {/* ── Photo: upload or link ─────────────────────────────── */}
        <div>
          <div className="mb-2 flex items-center justify-between gap-3">
            <span className="label mb-0">Photo (optional)</span>
            <div className="flex rounded-full border-2 border-ink bg-white p-0.5" role="tablist" aria-label="How to add a photo">
              <button
                type="button"
                role="tab"
                aria-selected={photoMode === "upload"}
                onClick={() => setPhotoMode("upload")}
                className={`tab flex items-center gap-1 px-3 py-1 text-xs ${photoMode === "upload" ? "tab-active" : ""}`}
              >
                <Upload className="h-3.5 w-3.5" /> Upload
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={photoMode === "link"}
                onClick={() => setPhotoMode("link")}
                className={`tab flex items-center gap-1 px-3 py-1 text-xs ${photoMode === "link" ? "tab-active" : ""}`}
              >
                <Link2 className="h-3.5 w-3.5" /> Paste link
              </button>
            </div>
          </div>

          {photoMode === "upload" ? (
            uploadedUrl ? (
              <div className="flex items-center gap-4 rounded-2xl border-2 border-ink bg-white p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={uploadedUrl} alt="Uploaded photo" className="h-20 w-20 shrink-0 rounded-xl border-2 border-ink object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="font-bold">Photo uploaded</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <label className="btn btn-secondary btn-sm cursor-pointer">
                      Change
                      <input
                        type="file"
                        accept={PHOTO_TYPES.join(",")}
                        className="sr-only"
                        onChange={(e) => {
                          handleFile(e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                    </label>
                    <button type="button" className="btn btn-ghost btn-sm text-danger" onClick={() => setUploadedUrl("")}>
                      <Trash2 className="h-4 w-4" /> Remove
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  handleFile(e.dataTransfer.files?.[0]);
                }}
                className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-ink px-4 py-7 text-center transition-colors ${
                  dragging ? "bg-brand-tint" : "bg-white hover:bg-paper"
                } ${uploading ? "pointer-events-none opacity-70" : ""}`}
              >
                {uploading ? (
                  <>
                    <Spinner className="h-7 w-7" />
                    <span className="font-bold">Uploading…</span>
                  </>
                ) : (
                  <>
                    <span className="flex h-12 w-12 -rotate-6 items-center justify-center rounded-xl border-2 border-ink bg-brand shadow-pop">
                      <ImagePlus className="h-6 w-6" />
                    </span>
                    <span className="font-bold">Tap to upload a photo</span>
                    <span className="text-xs text-muted">or drag it here · JPG, PNG, WebP or GIF · max 5 MB</span>
                  </>
                )}
                <input
                  type="file"
                  accept={PHOTO_TYPES.join(",")}
                  className="sr-only"
                  disabled={uploading}
                  onChange={(e) => {
                    handleFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
            )
          ) : (
            <div className="flex items-center gap-3">
              <input
                id="cand-img"
                type="url"
                aria-label="Photo link"
                className={`input flex-1 ${errors.image_url ? "input-error" : ""}`}
                placeholder="https://…"
                value={form.image_url}
                onChange={(e) => setForm({ ...form, image_url: e.target.value })}
              />
              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full border-2 border-ink bg-paper">
                {link && !imgFailed ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={link} alt="Preview" className="h-full w-full object-cover" onError={() => setImgFailed(true)} />
                ) : (
                  <Avatar name={form.name || "?"} seed={form.name || "x"} className="h-full w-full text-xs" />
                )}
              </div>
            </div>
          )}
          {photoMode === "upload" && uploadError && <p className="field-error">{uploadError}</p>}
          {photoMode === "link" && (errors.image_url || (link && imgFailed)) && (
            <p className="field-error">{errors.image_url || "We couldn't load this image."}</p>
          )}
        </div>

        <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || uploading}>
            {saving && <Spinner className="h-4 w-4" />} Add candidate
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ── Awards (award-sales campaigns) ──────────────────────────────────────── */
const MIN_AWARD_PRICE = 50;
const MIN_BID_PRICE = 1000;

function AwardsTab({ campaign, onChanged }: { campaign: CampaignDetail; onChanged: () => void }) {
  const toast = useToast();
  const params = useSearchParams();
  const awards = [...campaign.awards].sort((a, b) => a.sort_order - b.sort_order);
  // Auctions (created with ?bidding=1, or already holding bidding awards) start with bidding ticked.
  const biddingDefault = params.get("bidding") === "1" || awards.some((a) => a.is_bidding);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", price: "", sort_order: "0", bidding: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const minPrice = form.bidding ? MIN_BID_PRICE : MIN_AWARD_PRICE;

  function open() {
    setForm({ title: "", description: "", price: "", sort_order: String(awards.length), bidding: biddingDefault });
    setErrors({});
    setShowForm(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const t = form.title.trim();
    const price = Number(form.price);
    if (t.length < 2) errs.title = "Title must be at least 2 characters.";
    else if (t.length > 200) errs.title = "Title must be 200 characters or fewer.";
    if (form.description.length > 500) errs.description = "Description must be 500 characters or fewer.";
    if (!form.price || Number.isNaN(price)) errs.price = form.bidding ? "Enter the minimum bid." : "Enter a price.";
    else if (price < minPrice) errs.price = form.bidding ? `The minimum bid must be at least ${naira(minPrice)}` : `Minimum award price is ${naira(minPrice)}`;
    else if (!/^\d+(\.\d{1,2})?$/.test(form.price.trim())) errs.price = "Use at most 2 decimal places.";
    const order = Number(form.sort_order);
    if (!Number.isInteger(order) || order < 0) errs.sort_order = "Use a whole number, 0 or higher.";
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setSaving(true);
    try {
      await api(`/campaigns/${campaign.id}/awards`, {
        method: "POST",
        auth: true,
        body: {
          title: t,
          description: form.description.trim() || null,
          price_naira: Number(price.toFixed(2)),
          sort_order: order,
          is_bidding: form.bidding,
        },
      });
      toast("Award added");
      setShowForm(false);
      onChanged();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="h3">Awards</h2>
        {!showForm && (
          <button className="btn btn-primary btn-sm" onClick={open}>
            <Plus className="h-4 w-4" /> Add award
          </button>
        )}
      </div>

      {showForm && (
        <form onSubmit={save} noValidate className="card animate-pop space-y-5 p-6">
          <Field label="Award title" htmlFor="award-title" error={errors.title}>
            <input
              id="award-title"
              autoFocus
              className={`input ${errors.title ? "input-error" : ""}`}
              placeholder="e.g. Tallest Guy in Class"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </Field>
          <Field label="Description (optional)" htmlFor="award-desc" error={errors.description}>
            <input
              id="award-desc"
              maxLength={500}
              className={`input ${errors.description ? "input-error" : ""}`}
              placeholder="Short note about this award"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </Field>
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border-2 border-ink bg-white p-4">
            <input
              type="checkbox"
              className="mt-1 h-5 w-5 accent-ink"
              checked={form.bidding}
              onChange={(e) => setForm({ ...form, bidding: e.target.checked })}
            />
            <span>
              <span className="flex items-center gap-1.5 font-bold">
                <Gavel className="h-4 w-4" /> Sell by bidding
              </span>
              <span className="block text-sm text-muted">
                People bid from your minimum, at least ₦1,000 above the highest bid. Each bidder pays 70% of their first bid as a
                deposit. When the campaign ends, the highest bidder has 48 hours to pay the rest. Everyone else is refunded.
              </span>
            </span>
          </label>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label={form.bidding ? "Minimum bid (₦)" : "Price (₦)"}
              htmlFor="award-price"
              error={errors.price}
              helper={
                Number(form.price) >= minPrice
                  ? form.bidding
                    ? "You earn 90% of the winning bid"
                    : `You earn ${naira(Number(form.price) * 0.9)} when it sells`
                  : `Minimum ${naira(minPrice)}`
              }
            >
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-semibold text-muted">₦</span>
                <input
                  id="award-price"
                  type="number"
                  inputMode="decimal"
                  min={minPrice}
                  step="0.01"
                  className={`input num pl-9 ${errors.price ? "input-error" : ""}`}
                  placeholder={form.bidding ? "30000.00" : "5000.00"}
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                />
              </div>
            </Field>
            <Field label="Display order" htmlFor="award-order" error={errors.sort_order} helper="Lower numbers show first.">
              <input
                id="award-order"
                type="number"
                min={0}
                step={1}
                className={`input num ${errors.sort_order ? "input-error" : ""}`}
                value={form.sort_order}
                onChange={(e) => setForm({ ...form, sort_order: e.target.value })}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" className="btn btn-secondary" onClick={() => setShowForm(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving && <Spinner className="h-4 w-4" />} Save award
            </button>
          </div>
        </form>
      )}

      {awards.length === 0 && !showForm ? (
        <EmptyState
          icon={<Trophy className="h-6 w-6" />}
          title="No awards yet"
          text='Add awards people can buy, like "Tallest Guy in Class" or "Most Hardworking Student".'
          action={
            <button className="btn btn-primary" onClick={open}>
              Add your first award
            </button>
          }
        />
      ) : (
        <div className="card divide-y-2 divide-dashed divide-ink/10 px-5">
          {awards.map((a) => (a.is_bidding ? <BiddingAwardRow key={a.id} a={a} onChanged={onChanged} /> : <AwardRow key={a.id} a={a} />))}
        </div>
      )}

      <p className="flex items-start gap-2 text-sm text-muted">
        <Lock className="mt-0.5 h-4 w-4 shrink-0" />
        Awards can&apos;t be edited or removed after they&apos;re added, so double-check titles, prices and the bidding option before saving.
      </p>
    </div>
  );
}

function AwardRow({ a }: { a: Award }) {
  const pill =
    a.status === "won"
      ? { label: "SOLD", cls: "bg-gold" }
      : a.status === "reserved"
        ? { label: "ON HOLD", cls: "bg-white" }
        : { label: "AVAILABLE", cls: "bg-brand" };
  return (
    <div className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-ink bg-gold">
          <Trophy className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="truncate font-bold">{a.title}</p>
          <p className="truncate text-sm text-muted">
            {a.status === "won" ? (
              <>
                Won by <span className="font-semibold text-ink">{a.winner_name}</span>
              </>
            ) : (
              a.description || "No description"
            )}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-3 pl-14 sm:pl-0">
        <span className="num font-extrabold">{naira(a.price_naira)}</span>
        <span className={`rounded-full border-2 border-ink px-2.5 py-0.5 font-display text-[11px] font-extrabold tracking-wider ${pill.cls}`}>
          {pill.label}
        </span>
      </div>
    </div>
  );
}

const BID_STATE_PILL: Record<string, { label: string; cls: string }> = {
  open: { label: "BIDDING", cls: "bg-sky" },
  awaiting_payment: { label: "AWAITING PAYMENT", cls: "bg-white" },
  awaiting_creator: { label: "YOUR DECISION", cls: "bg-bubble" },
  sold: { label: "SOLD", cls: "bg-gold" },
  void: { label: "VOID", cls: "bg-white text-muted" },
  unsold: { label: "NO BIDS", cls: "bg-white text-muted" },
};

const DEPOSIT_LABEL: Record<string, string> = {
  paid: "deposit held",
  applied: "paid in full",
  refunding: "refunding",
  refunded: "refunded",
  refund_failed: "refund failed: refund in Bachs",
  forfeited: "deposit forfeited",
};

function BiddingAwardRow({ a, onChanged }: { a: Award; onChanged: () => void }) {
  const toast = useToast();
  const [bids, setBids] = useState<BidAdmin[] | null>(null);
  const [showBids, setShowBids] = useState(false);
  const [confirm, setConfirm] = useState<null | "offer_next" | "void">(null);
  const [busy, setBusy] = useState(false);
  const state = a.status === "won" ? "sold" : a.bid_state || "open";
  const pill = BID_STATE_PILL[state] || BID_STATE_PILL.open;

  async function toggleBids() {
    const next = !showBids;
    setShowBids(next);
    if (next) {
      try {
        setBids(await api<BidAdmin[]>(`/awards/${a.id}/bids`, { auth: true }));
      } catch (err) {
        toast((err as Error).message, "error");
      }
    }
  }

  async function decide() {
    if (!confirm) return;
    setBusy(true);
    try {
      await api(`/awards/${a.id}/bidding/decision`, { method: "POST", auth: true, body: { action: confirm } });
      toast(confirm === "void" ? "Award voided. Held deposits are being refunded." : `Offered to ${a.runner_up_name}. They have 48 hours to pay.`);
      setConfirm(null);
      onChanged();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="py-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-ink bg-gold">
            <Gavel className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-bold">{a.title}</p>
            <p className="truncate text-sm text-muted">
              {state === "sold" && a.winner_name ? (
                <>
                  Won by <span className="font-semibold text-ink">{a.winner_name}</span>
                </>
              ) : a.highest_bid_naira != null ? (
                `${a.bid_count} ${a.bid_count === 1 ? "bid" : "bids"} · highest ${naira(a.highest_bid_naira)}${a.leader_name ? ` (${a.leader_name})` : ""}`
              ) : (
                `Minimum bid ${naira(a.price_naira)} · no bids yet`
              )}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-3 pl-14 sm:pl-0">
          <span className="num font-extrabold">{naira(a.highest_bid_naira ?? a.price_naira)}</span>
          <span className={`rounded-full border-2 border-ink px-2.5 py-0.5 font-display text-[11px] font-extrabold tracking-wider ${pill.cls}`}>
            {pill.label}
          </span>
        </div>
      </div>

      {state === "awaiting_payment" && a.pay_by && (
        <p className="mt-3 rounded-xl bg-paper px-3 py-2 text-sm font-medium">
          Bidding closed. The winner has until {new Date(a.pay_by).toLocaleString()} to pay the rest.
        </p>
      )}
      {state === "awaiting_creator" && (
        <div className="mt-3 rounded-2xl border-2 border-ink bg-bubble/30 p-4 text-sm">
          <p className="font-semibold">
            The winner didn&apos;t pay in time and lost their deposit.
            {a.runner_up_name ? ` Runner-up: ${a.runner_up_name} at ${naira(a.runner_up_naira)}.` : ""}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {a.runner_up_name && (
              <button className="btn btn-primary btn-sm" onClick={() => setConfirm("offer_next")}>
                Offer to {a.runner_up_name}
              </button>
            )}
            <button className="btn btn-danger-outline btn-sm" onClick={() => setConfirm("void")}>
              Void award
            </button>
          </div>
        </div>
      )}

      {(a.bid_count ?? 0) > 0 && (
        <button className="mt-2 text-sm font-semibold underline underline-offset-2" onClick={toggleBids}>
          {showBids ? "Hide bids" : "See all bids"}
        </button>
      )}
      {showBids && (
        <ul className="mt-2 divide-y divide-line rounded-xl border border-line bg-white px-3 text-sm">
          {bids === null ? (
            <li className="py-3 text-muted">Loading…</li>
          ) : (
            bids.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="min-w-0">
                  <span className="font-semibold">{b.bidder_name}</span>{" "}
                  <span className="text-muted">
                    · {b.bidder_email}
                    {b.bidder_phone ? ` · ${b.bidder_phone}` : ""}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="num font-bold">{naira(b.amount_naira)}</span>
                  <span className="text-xs text-muted">{DEPOSIT_LABEL[b.deposit_status] || b.deposit_status}</span>
                </span>
              </li>
            ))
          )}
        </ul>
      )}

      <ConfirmDialog
        open={!!confirm}
        title={confirm === "void" ? `Void “${a.title}”?` : `Offer to ${a.runner_up_name}?`}
        body={
          confirm === "void"
            ? "Nobody gets the award. Any deposit still held is refunded."
            : `${a.runner_up_name} gets 48 hours to pay the rest of their ${naira(a.runner_up_naira)} bid. If they don't, they lose their deposit too.`
        }
        confirmLabel={confirm === "void" ? "Void award" : "Offer award"}
        danger={confirm === "void"}
        loading={busy}
        onClose={() => setConfirm(null)}
        onConfirm={decide}
      />
    </div>
  );
}

/* ── Results ───────────────────────────────────────────────────────────── */
function ResultsTab({ campaignId }: { campaignId: string }) {
  const { data, loading, error, reload } = useResults(campaignId);
  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <Link href={`/c/${campaignId}/results`} target="_blank" className="btn btn-secondary btn-sm">
          <ExternalLink className="h-4 w-4" /> Open public results page
        </Link>
      </div>
      {loading ? (
        <ResultsSkeleton />
      ) : error || !data ? (
        <EmptyState
          icon={<AlertTriangle className="h-6 w-6" />}
          title="We couldn't load these results."
          action={
            <button className="btn btn-primary" onClick={reload}>
              Try again
            </button>
          }
        />
      ) : (
        <ResultsList results={data} />
      )}
    </div>
  );
}

/* ── Team ──────────────────────────────────────────────────────────────── */
function TeamTab({ campaign, myEmail }: { campaign: CampaignDetail; myEmail: string }) {
  const toast = useToast();
  const router = useRouter();
  const isOwner = campaign.my_role === "owner";
  const { data: team, loading, error, reload, refresh } = useFetch<Team>(
    () => api<Team>(`/campaigns/${campaign.id}/admins`, { auth: true }),
    [campaign.id]
  );
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<{ id: string; label: string; self: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const signUpLink = typeof window !== "undefined" ? `${window.location.origin}/register` : "/register";

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const v = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
      setEmailError("Enter a valid email address.");
      return;
    }
    setEmailError("");
    setAdding(true);
    try {
      await api(`/campaigns/${campaign.id}/admins`, { method: "POST", auth: true, body: { email: v } });
      toast(`Invite sent to ${v}`);
      setEmail("");
      refresh();
    } catch (err) {
      setEmailError((err as Error).message);
    } finally {
      setAdding(false);
    }
  }

  async function remove() {
    if (!removing) return;
    setBusy(true);
    try {
      await api(`/campaigns/${campaign.id}/admins/${removing.id}`, { method: "DELETE", auth: true });
      if (removing.self) {
        toast("You left the campaign");
        router.replace("/dashboard");
        return;
      }
      toast("Admin removed");
      setRemoving(null);
      refresh();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-[760px] space-y-8">
      {isOwner && (
        <form onSubmit={add} noValidate className="card space-y-4 p-6 md:p-7">
          <div>
            <h2 className="h3 flex items-center gap-2">
              <UserPlus className="h-6 w-6" /> Invite an admin
            </h2>
            <p className="mt-1 text-sm text-muted">
              Admins can add positions and candidates, edit details, and pause or resume voting. Only you can see earnings,
              withdraw, and manage the team.
            </p>
          </div>
          <Field label="Their email (Gmail or any email)" htmlFor="admin-email" error={emailError}>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="admin-email"
                type="email"
                autoComplete="off"
                className={`input flex-1 ${emailError ? "input-error" : ""}`}
                placeholder="friend@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <button type="submit" className="btn btn-primary shrink-0" disabled={adding}>
                {adding ? <Spinner className="h-4 w-4" /> : <Plus className="h-4 w-4" />} Send invite
              </button>
            </div>
          </Field>
          <div className="flex flex-col gap-2 rounded-2xl border-2 border-dashed border-ink/30 bg-paper p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-2 font-medium">
              <Mail className="mt-0.5 h-4 w-4 shrink-0" />
              They&apos;ll get a popup and a notification to accept when they sign in with this email. New to VotePay? Send them the sign-up link.
            </p>
            <button
              type="button"
              className="btn btn-secondary btn-sm shrink-0"
              onClick={() => navigator.clipboard?.writeText(signUpLink).then(() => toast("Sign-up link copied"))}
            >
              <Copy className="h-4 w-4" /> Copy link
            </button>
          </div>
        </form>
      )}

      <section>
        <h2 className="h3">Who runs this campaign</h2>
        <div className="card mt-4 px-5">
          {loading ? (
            <>
              <div className="skeleton my-4 h-10 w-full" />
              <div className="skeleton my-4 h-10 w-2/3" />
            </>
          ) : error || !team ? (
            <div className="py-8 text-center">
              <p className="font-semibold text-muted">We couldn&apos;t load the team.</p>
              <button className="btn btn-secondary btn-sm mt-3" onClick={reload}>
                Try again
              </button>
            </div>
          ) : (
            <ul className="divide-y-2 divide-dashed divide-ink/10">
              <li className="flex items-center gap-3 py-4">
                <Avatar name={team.owner_name} seed={team.owner_email} className="h-11 w-11 shrink-0 rounded-full border-2 border-ink text-xs" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 truncate font-bold">
                    {team.owner_name}
                    {team.owner_email === myEmail.toLowerCase() && <span className="text-xs font-semibold text-muted">(you)</span>}
                  </p>
                  <p className="truncate text-sm text-muted">{team.owner_email}</p>
                </div>
                <span className="flex shrink-0 items-center gap-1 rounded-full border-2 border-ink bg-gold px-2.5 py-0.5 font-display text-[11px] font-extrabold tracking-wider">
                  <Crown className="h-3.5 w-3.5 fill-ink" /> CREATOR
                </span>
              </li>
              {team.admins.map((a) => {
                const self = a.email === myEmail.toLowerCase();
                return (
                  <li key={a.id} className="flex items-center gap-3 py-4">
                    <Avatar name={a.full_name || a.email} seed={a.email} className="h-11 w-11 shrink-0 rounded-full border-2 border-ink text-xs" />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 truncate font-bold">
                        {a.full_name || a.email}
                        {self && <span className="text-xs font-semibold text-muted">(you)</span>}
                      </p>
                      <p className="truncate text-sm text-muted">
                        {a.status === "pending"
                          ? a.full_name
                            ? `${a.email} · waiting for them to accept`
                            : `${a.email} · hasn't signed up yet`
                          : a.status === "declined"
                            ? `${a.email} · declined. Send a new invite to ask again.`
                            : a.full_name
                              ? a.email
                              : ""}
                      </p>
                    </div>
                    <span
                      className={`hidden shrink-0 rounded-full border-2 border-ink px-2.5 py-0.5 font-display text-[11px] font-extrabold tracking-wider sm:inline-block ${
                        a.status === "accepted" ? "bg-grape text-white" : a.status === "pending" ? "bg-gold" : "bg-white text-muted"
                      }`}
                    >
                      {a.status === "accepted" ? "ADMIN" : a.status === "pending" ? "INVITED" : "DECLINED"}
                    </span>
                    {(isOwner || self) && (
                      <button
                        className="btn btn-ghost btn-sm shrink-0 px-3 text-danger"
                        aria-label={self ? "Leave campaign" : a.status === "accepted" ? `Remove ${a.full_name || a.email}` : `Cancel invite for ${a.email}`}
                        title={self ? "Leave campaign" : a.status === "accepted" ? "Remove admin" : "Cancel invite"}
                        onClick={() => setRemoving({ id: a.id, label: a.full_name || a.email, self })}
                      >
                        {self ? <LogOut className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
                      </button>
                    )}
                  </li>
                );
              })}
              {!team.admins.length && (
                <li className="py-6 text-center text-sm font-semibold text-muted">
                  {isOwner ? "No admins yet. Invite someone above to share the work." : "No other admins."}
                </li>
              )}
            </ul>
          )}
        </div>
      </section>

      <ConfirmDialog
        open={!!removing}
        title={removing?.self ? "Leave this campaign?" : `Remove ${removing?.label ?? ""}?`}
        body={
          removing?.self
            ? "You'll lose access straight away. The creator can add you back."
            : "They'll lose access to this campaign straight away. You can add them again later."
        }
        confirmLabel={removing?.self ? "Leave campaign" : "Remove admin"}
        danger
        loading={busy}
        onClose={() => setRemoving(null)}
        onConfirm={remove}
      />
    </div>
  );
}

/* ── Settings ──────────────────────────────────────────────────────────── */
function SettingsTab({ campaign, onSaved }: { campaign: CampaignDetail; onSaved: (c: Campaign) => void }) {
  const toast = useToast();
  const initial = {
    title: campaign.title,
    description: campaign.description || "",
    starts: toLocalInput(campaign.starts_at),
    ends: toLocalInput(campaign.ends_at),
    cover: campaign.cover_image_url || "",
  };
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const t = form.title.trim();
    if (t.length < 3) errs.title = "Title must be at least 3 characters.";
    else if (t.length > 200) errs.title = "Title must be 200 characters or fewer.";
    if (form.starts && form.ends && new Date(form.ends) <= new Date(form.starts)) errs.ends = "End date must be after the start date";
    setErrors(errs);
    if (Object.keys(errs).length) return;

    // Only send changed fields.
    const body: Record<string, string | null> = {};
    if (t !== initial.title) body.title = t;
    if (form.description.trim() !== initial.description.trim() && form.description.trim()) body.description = form.description.trim();
    if (form.starts !== initial.starts && form.starts) body.starts_at = fromLocalInput(form.starts);
    if (form.ends !== initial.ends && form.ends) body.ends_at = fromLocalInput(form.ends);
    if (form.cover.trim() !== initial.cover) body.cover_image_url = form.cover.trim(); // "" removes it

    if (!Object.keys(body).length) {
      toast("Changes saved");
      return;
    }

    setSaving(true);
    try {
      const updated = await api<Campaign>(`/campaigns/${campaign.id}`, { method: "PUT", auth: true, body });
      onSaved(updated);
      toast("Changes saved");
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="card max-w-[720px] space-y-6 p-6 md:p-8">
      <Field label="Campaign title" htmlFor="s-title" error={errors.title}>
        <input id="s-title" className={`input ${errors.title ? "input-error" : ""}`} value={form.title} onChange={set("title")} />
      </Field>
      <Field label="Description" htmlFor="s-desc" helper={<span className="num block text-right">{form.description.length} / 2000</span>}>
        <textarea id="s-desc" maxLength={2000} className="input" value={form.description} onChange={set("description")} />
      </Field>
      <Field
        label="Cover image"
        htmlFor="s-cover"
        helper="Shown at the top of your campaign page and when the link is shared on WhatsApp, X or Instagram."
      >
        <ImagePicker value={form.cover} onChange={(url) => setForm({ ...form, cover: url })} />
      </Field>
      <div className="grid gap-6 md:grid-cols-2">
        <Field label="Start date & time" htmlFor="s-starts" helper="The campaign opens automatically at this time.">
          <input id="s-starts" type="datetime-local" className="input" value={form.starts} onChange={set("starts")} />
        </Field>
        <Field label="End date & time" htmlFor="s-ends" error={errors.ends} helper="It closes automatically at this time. Move it later to extend.">
          <input id="s-ends" type="datetime-local" className={`input ${errors.ends ? "input-error" : ""}`} value={form.ends} onChange={set("ends")} />
        </Field>
      </div>
      {campaign.campaign_type !== "awards" && (
        <Field label="Price per vote" htmlFor="s-price" helper="The price can't be changed after the campaign is created.">
          <input id="s-price" readOnly disabled className="input num bg-paper" value={naira(campaign.vote_price_naira)} />
        </Field>
      )}
      <div className="flex justify-end border-t border-line pt-6">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? (
            <>
              <Spinner className="h-5 w-5" /> Saving…
            </>
          ) : (
            "Save changes"
          )}
        </button>
      </div>
    </form>
  );
}

function ManageSkeleton() {
  return (
    <div className="space-y-6">
      <div className="skeleton h-4 w-32" />
      <div className="skeleton h-10 w-2/3" />
      <div className="skeleton h-11 w-full max-w-xl" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-28 rounded-[20px]" />
        ))}
      </div>
    </div>
  );
}