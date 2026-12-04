// File: frontend/components/Notifications.tsx
"use client";

import {
  Activity,
  Bell,
  CheckCheck,
  Mail,
  PlusCircle,
  Settings,
  Trophy,
  Users,
  Vote,
  Wallet,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "@/lib/api";
import { naira, timeAgo } from "@/lib/format";
import type { ActivityKind, Invite, Notification, NotificationsResponse } from "@/lib/types";
import { useToast } from "./Toast";
import { Modal, Spinner } from "./ui";

const POLL_MS = 20000;
const SEEN_INVITES_KEY = "votepay_seen_invites";

/** Fired after joining a campaign so the dashboard list reloads. */
export const CAMPAIGNS_CHANGED = "votepay:campaigns-changed";

interface NotificationsState {
  invites: Invite[];
  notifications: Notification[];
  unread: number;
  panelOpen: boolean;
  openPanel: () => void;
  closePanel: () => void;
  respond: (invite: Invite, accept: boolean) => Promise<void>;
  busyInvite: string | null;
}

const Ctx = createContext<NotificationsState | null>(null);

export function useNotifications() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useNotifications must be used inside NotificationsProvider");
  return ctx;
}

/* ── Provider: polls invites + activity, shows the invite popup ────────────── */
export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const toast = useToast();
  const router = useRouter();
  const [invites, setInvites] = useState<Invite[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadActivity, setUnreadActivity] = useState(0);
  const [panelOpen, setPanelOpen] = useState(false);
  const [popupInvites, setPopupInvites] = useState<Invite[]>([]);
  const [busyInvite, setBusyInvite] = useState<string | null>(null);
  const knownIds = useRef<Set<string> | null>(null);
  const knownInviteIds = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    const [inv, notif] = await Promise.all([
      api<Invite[]>("/invites", { auth: true }).catch(() => null),
      api<NotificationsResponse>("/notifications", { auth: true }).catch(() => null),
    ]);

    if (inv) {
      setInvites(inv);
      // Popup for invites this browser hasn't shown yet (e.g. right after signing up).
      let seen: string[] = [];
      try {
        seen = JSON.parse(localStorage.getItem(SEEN_INVITES_KEY) || "[]");
      } catch {}
      const fresh = inv.filter((i) => !seen.includes(i.id));
      if (fresh.length) setPopupInvites(fresh);
      // A new invite while already on the page also gets a toast.
      if (knownInviteIds.current) {
        const brandNew = inv.filter((i) => !knownInviteIds.current!.has(i.id));
        if (brandNew.length) toast(`New invite: help run “${brandNew[0].campaign_title}”`);
      }
      knownInviteIds.current = new Set(inv.map((i) => i.id));
    }

    if (notif) {
      // Toast anything that arrived since the last check (not on first load).
      if (knownIds.current) {
        const brandNew = notif.items.filter((n) => !knownIds.current!.has(n.id));
        if (brandNew.length === 1) toast(brandNew[0].message);
        else if (brandNew.length > 1) toast(`${brandNew.length} new updates on your campaigns`);
      }
      knownIds.current = new Set(notif.items.map((n) => n.id));
      setNotifications(notif.items);
      setUnreadActivity(notif.unread_count);
    }
  }, [toast]);

  useEffect(() => {
    load();
    const t = setInterval(load, POLL_MS);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  function markInvitesSeen(ids: string[]) {
    try {
      const seen: string[] = JSON.parse(localStorage.getItem(SEEN_INVITES_KEY) || "[]");
      localStorage.setItem(SEEN_INVITES_KEY, JSON.stringify(Array.from(new Set([...seen, ...ids])).slice(-200)));
    } catch {}
  }

  async function respond(invite: Invite, accept: boolean) {
    setBusyInvite(invite.id);
    try {
      await api(`/invites/${invite.id}/${accept ? "accept" : "decline"}`, { method: "POST", auth: true });
      markInvitesSeen([invite.id]);
      setInvites((all) => all.filter((i) => i.id !== invite.id));
      setPopupInvites((all) => all.filter((i) => i.id !== invite.id));
      if (accept) {
        toast(`You're now an admin of “${invite.campaign_title}”`);
        window.dispatchEvent(new Event(CAMPAIGNS_CHANGED));
        setPanelOpen(false);
        router.push(`/dashboard/campaigns/${invite.campaign_id}`);
      } else {
        toast("Invite declined");
      }
      load();
    } catch (err) {
      toast((err as Error).message, "error");
      load();
    } finally {
      setBusyInvite(null);
    }
  }

  function openPanel() {
    setPanelOpen(true);
    if (unreadActivity > 0) {
      api("/notifications/read", { method: "POST", auth: true })
        .then(() => setUnreadActivity(0))
        .catch(() => {});
    }
  }

  function closePopup() {
    markInvitesSeen(popupInvites.map((i) => i.id));
    setPopupInvites([]);
  }

  const value: NotificationsState = {
    invites,
    notifications,
    unread: unreadActivity + invites.length,
    panelOpen,
    openPanel,
    closePanel: () => {
      setPanelOpen(false);
      setNotifications((all) => all.map((n) => ({ ...n, unread: false })));
    },
    respond,
    busyInvite,
  };

  return (
    <Ctx.Provider value={value}>
      {children}
      <NotificationsPanel />
      <InvitePopup invites={popupInvites} onClose={closePopup} />
    </Ctx.Provider>
  );
}

/* ── Bell button with unread badge ─────────────────────────────────────────── */
export function NotificationBell({ dark = false }: { dark?: boolean }) {
  const { unread, openPanel } = useNotifications();
  return (
    <button
      onClick={openPanel}
      aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      className={`relative flex h-10 w-10 items-center justify-center rounded-full border-2 transition-transform hover:-rotate-12 ${
        dark ? "border-white/20 bg-white/10 text-white" : "border-ink bg-white text-ink shadow-[2px_2px_0_0_#0D0D0D]"
      }`}
    >
      <Bell className="h-5 w-5" strokeWidth={2.25} />
      {unread > 0 && (
        <span className="num absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-ink bg-bubble px-1 text-[11px] font-extrabold text-ink">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </button>
  );
}

/* ── Slide-over panel ──────────────────────────────────────────────────────── */
const KIND: Record<ActivityKind, { icon: typeof Vote; bg: string }> = {
  vote: { icon: Vote, bg: "bg-brand" },
  award: { icon: Trophy, bg: "bg-gold" },
  status: { icon: Activity, bg: "bg-sky" },
  content: { icon: PlusCircle, bg: "bg-white" },
  team: { icon: Users, bg: "bg-grape text-white" },
  withdrawal: { icon: Wallet, bg: "bg-bubble" },
  settings: { icon: Settings, bg: "bg-white" },
};

function NotificationsPanel() {
  const { panelOpen, closePanel, invites, notifications, respond, busyInvite } = useNotifications();
  const router = useRouter();

  useEffect(() => {
    if (!panelOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closePanel();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [panelOpen, closePanel]);

  if (!panelOpen || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label="Notifications">
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-[2px] animate-fadeIn" onClick={closePanel} />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-[420px] flex-col border-l-2 border-ink bg-paper shadow-lift animate-fadeIn">
        <header className="flex items-center justify-between border-b-2 border-ink px-5 py-4">
          <h2 className="font-display text-2xl font-extrabold tracking-tight">Notifications</h2>
          <button
            aria-label="Close notifications"
            onClick={closePanel}
            className="rounded-full border-2 border-ink bg-white p-1.5 shadow-[2px_2px_0_0_#0D0D0D] transition-transform hover:rotate-90"
          >
            <X className="h-4 w-4" strokeWidth={3} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {invites.length > 0 && (
            <section className="mb-6">
              <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-muted">Invites</h3>
              <ul className="space-y-3">
                {invites.map((inv) => (
                  <li key={inv.id} className="rounded-2xl border-2 border-ink bg-white p-4 shadow-pop">
                    <p className="flex items-start gap-2 font-semibold">
                      <Mail className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        <span className="font-bold">{inv.invited_by}</span> invited you to help run{" "}
                        <span className="font-bold">“{inv.campaign_title}”</span>
                      </span>
                    </p>
                    <p className="mt-1 pl-6 text-xs text-muted">{timeAgo(inv.created_at)}</p>
                    <div className="mt-3 flex gap-2 pl-6">
                      <button className="btn btn-primary btn-sm" disabled={busyInvite === inv.id} onClick={() => respond(inv, true)}>
                        {busyInvite === inv.id && <Spinner className="h-4 w-4" />} Accept
                      </button>
                      <button className="btn btn-secondary btn-sm" disabled={busyInvite === inv.id} onClick={() => respond(inv, false)}>
                        Decline
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-muted">Activity</h3>
          {notifications.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-ink/30 px-4 py-10 text-center">
              <CheckCheck className="mx-auto h-8 w-8 text-muted" />
              <p className="mt-2 font-semibold text-muted">Nothing yet. Votes, sales and team updates show up here.</p>
            </div>
          ) : (
            <ul className="space-y-2">
              {notifications.map((n) => {
                const k = KIND[n.kind] || KIND.settings;
                return (
                  <li key={n.id}>
                    <button
                      onClick={() => {
                        closePanel();
                        router.push(`/dashboard/campaigns/${n.campaign_id}`);
                      }}
                      className={`flex w-full items-start gap-3 rounded-2xl border-2 p-3 text-left transition-colors hover:bg-white ${
                        n.unread ? "border-ink bg-white" : "border-transparent"
                      }`}
                    >
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 border-ink ${k.bg}`}>
                        <k.icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold leading-snug">{n.message}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                          <span className="truncate">{n.campaign_title}</span>
                          <span>·</span>
                          <span>{timeAgo(n.created_at)}</span>
                        </span>
                      </span>
                      {n.amount_naira !== null && (
                        <span className="num shrink-0 rounded-full border-2 border-ink bg-brand px-2 py-0.5 text-xs font-extrabold">
                          +{naira(n.amount_naira, 0)}
                        </span>
                      )}
                      {n.unread && <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-bubble" aria-label="Unread" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </div>,
    document.body
  );
}

/* ── Popup for new invites (shows right after sign-up or sign-in) ──────────── */
function InvitePopup({ invites, onClose }: { invites: Invite[]; onClose: () => void }) {
  const { respond, busyInvite } = useNotifications();
  const invite = invites[0];
  if (!invite) return null;

  return (
    <Modal open={!!invite} onClose={onClose} title="You've been invited" maxWidth="sm:max-w-[440px]">
      <div className="text-center">
        <span className="mx-auto flex h-16 w-16 -rotate-6 items-center justify-center rounded-2xl border-2 border-ink bg-grape text-white shadow-pop">
          <Users className="h-8 w-8" />
        </span>
        <h2 className="h3 mt-5">You&apos;ve been invited!</h2>
        <p className="mt-2 text-muted">
          <span className="font-bold text-ink">{invite.invited_by}</span> wants you to help run{" "}
          <span className="font-bold text-ink">“{invite.campaign_title}”</span> as an admin.
        </p>
        <ul className="mt-5 space-y-1.5 rounded-2xl border-2 border-ink bg-white p-4 text-left text-sm font-medium">
          <li>
            ✅ Add {invite.campaign_type === "awards" ? "awards" : "positions and candidates"} and edit details
          </li>
          <li>✅ Change the dates, and pause or resume the campaign</li>
          <li>✅ Get notified about every {invite.campaign_type === "awards" ? "sale" : "vote"}</li>
          <li>🔒 Earnings and withdrawals stay with the creator</li>
        </ul>
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row">
          <button className="btn btn-secondary flex-1" disabled={busyInvite === invite.id} onClick={() => respond(invite, false)}>
            Decline
          </button>
          <button className="btn btn-primary flex-1" disabled={busyInvite === invite.id} onClick={() => respond(invite, true)}>
            {busyInvite === invite.id && <Spinner className="h-4 w-4" />} Accept invite
          </button>
        </div>
        {invites.length > 1 && (
          <p className="mt-4 text-xs font-semibold text-muted">
            +{invites.length - 1} more invite{invites.length > 2 ? "s" : ""}. Answer this one to see the next.
          </p>
        )}
      </div>
    </Modal>
  );
}