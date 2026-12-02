// File: frontend/components/ui.tsx
"use client";

import { Loader2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { gradientFor, initials } from "@/lib/format";
import { useReducedMotion } from "@/lib/hooks";
import type { CampaignStatus } from "@/lib/types";

/* ── Logo ─────────────────────────────────────────────────────────────── */
/** The ballot-box mark on its own (favicon, avatars, loaders). `light` = on a dark background. */
export function LogoMark({ light = false, className = "h-10 w-10" }: { light?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <g transform="rotate(-12 32 20)">
        <rect x="22" y="5" width="19" height="25" rx="3.5" fill="#FFF6E5" stroke="#0D0D0D" strokeWidth="2.5" />
        <path d="M26.5 15.5l4 4 6.5-8" fill="none" stroke="#0D0D0D" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <rect
        x="9" y="25" width="46" height="33" rx="8" fill="#0D0D0D"
        stroke={light ? "#FFFFFF" : "none"} strokeWidth={light ? 2 : 0}
      />
      <rect x="21" y="28.5" width="22" height="3.5" rx="1.75" fill="#2E2E33" />
      <path d="M4 47c4 9 22 9 40-1" fill="none" stroke="#9BE11E" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M20 40l8.5 9.5L46 31" fill="none" stroke="#C6FF3D" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M49 4l-1.5 7M57 9l-6 5" fill="none" stroke="#9BE11E" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ light = false, href = "/" }: { light?: boolean; href?: string }) {
  return (
    <Link href={href} className="group flex items-center gap-1.5" aria-label="VotePay home">
      <LogoMark light={light} className="h-11 w-11 transition-transform group-hover:-rotate-6" />
      <span className="font-display text-[24px] font-extrabold leading-none tracking-tight">
        <span className={light ? "text-white" : "text-ink"}>Vote</span>
        <span className={light ? "text-brand" : "text-[#7CC414]"}>Pay</span>
      </span>
    </Link>
  );
}

/* ── Status badge ─────────────────────────────────────────────────────── */
const STATUS_STYLE: Record<CampaignStatus, { label: string; cls: string }> = {
  active: { label: "LIVE", cls: "bg-brand text-ink" },
  draft: { label: "DRAFT", cls: "bg-white text-ink" },
  paused: { label: "PAUSED", cls: "bg-gold text-ink" },
  ended: { label: "ENDED", cls: "bg-danger text-white" },
};

export function StatusBadge({ status }: { status: CampaignStatus }) {
  const s = STATUS_STYLE[status] || STATUS_STYLE.draft;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border-2 border-ink px-2.5 py-0.5 font-display text-[11px] font-extrabold tracking-wider shadow-[2px_2px_0_0_#0D0D0D] ${s.cls}`}
    >
      {status === "active" && (
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ink opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-ink" />
        </span>
      )}
      {s.label}
    </span>
  );
}

export function LiveDot() {
  return (
    <span className="relative flex h-2.5 w-2.5">
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-bubble opacity-75" />
      <span className="relative inline-flex h-2.5 w-2.5 rounded-full border border-ink bg-bubble" />
    </span>
  );
}

/* ── Spinner ──────────────────────────────────────────────────────────── */
export function Spinner({ className = "h-5 w-5" }: { className?: string }) {
  return <Loader2 className={`animate-spin ${className}`} />;
}

/* ── Candidate avatar ─────────────────────────────────────────────────── */
export function Avatar({
  name,
  src,
  seed,
  className = "h-10 w-10 rounded-full text-sm",
}: {
  name: string;
  src?: string | null;
  seed: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (src && !failed) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={name} onError={() => setFailed(true)} className={`object-cover ${className}`} />;
  }
  return (
    <div
      className={`flex items-center justify-center bg-gradient-to-br font-display font-extrabold text-ink ${gradientFor(seed)} ${className}`}
      aria-label={name}
    >
      {initials(name)}
    </div>
  );
}

/* ── Progress bar (animates on load) ──────────────────────────────────── */
export function ProgressBar({ value, color = "bg-brand", className = "h-3" }: { value: number; color?: string; className?: string }) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const t = requestAnimationFrame(() => setW(Math.max(0, Math.min(100, value))));
    return () => cancelAnimationFrame(t);
  }, [value]);
  return (
    <div className={`w-full overflow-hidden rounded-full border-2 border-ink bg-white ${className}`}>
      <div className={`h-full ${color} transition-[width] duration-[600ms] ease-out ${w > 0 ? "border-r-2 border-ink" : ""}`} style={{ width: `${w}%` }} />
    </div>
  );
}

/* ── Count-up number ──────────────────────────────────────────────────── */
export function CountUp({ value, format = (n: number) => n.toLocaleString("en-NG") }: { value: number; format?: (n: number) => string }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(0);
  const first = useRef(true);

  useEffect(() => {
    if (reduced || !first.current) {
      setShown(value);
      return;
    }
    first.current = false;
    const start = performance.now();
    const dur = 900;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / dur);
      setShown(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reduced]);

  return <>{format(shown)}</>;
}

/* ── Modal / bottom sheet ─────────────────────────────────────────────── */
export function Modal({
  open,
  onClose,
  title,
  children,
  maxWidth = "sm:max-w-[480px]",
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  // Keep the latest onClose without re-running the open/close effect.
  // (Parents often pass a new function every render; re-running the effect
  // would steal focus from whatever field the user is typing in.)
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const prevFocus = document.activeElement as HTMLElement | null;
    setTimeout(() => panelRef.current?.querySelector<HTMLElement>("input,button,textarea,select")?.focus(), 30);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
      if (e.key === "Tab" && panelRef.current) {
        const els = panelRef.current.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),input:not([disabled]),textarea,select,[tabindex]:not([tabindex="-1"])'
        );
        if (!els.length) return;
        const firstEl = els[0];
        const lastEl = els[els.length - 1];
        if (e.shiftKey && document.activeElement === firstEl) {
          e.preventDefault();
          lastEl.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          firstEl.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.();
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-ink/50 backdrop-blur-[3px] animate-fadeIn" onClick={onClose} />
      <div
        ref={panelRef}
        className={`relative max-h-[92vh] w-full overflow-y-auto rounded-t-[28px] border-2 border-b-0 border-ink bg-paper p-6 animate-sheetUp sm:animate-pop sm:rounded-[28px] sm:border-b-2 sm:shadow-lift ${maxWidth}`}
      >
        <button
          aria-label="Close"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full border-2 border-ink bg-white p-1.5 shadow-[2px_2px_0_0_#0D0D0D] transition-transform hover:rotate-90"
        >
          <X className="h-4 w-4" strokeWidth={3} />
        </button>
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-ink sm:hidden" />
        {children}
      </div>
    </div>,
    document.body
  );
}

/* ── Confirm dialog ───────────────────────────────────────────────────── */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  danger = false,
  loading = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="sm:max-w-[420px]">
      <h3 className="h3 pr-8">{title}</h3>
      <p className="mt-2 text-muted">{body}</p>
      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button className="btn btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <button className={`btn ${danger ? "btn-danger" : "btn-primary"}`} onClick={onConfirm} disabled={loading}>
          {loading && <Spinner className="h-4 w-4" />}
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

/* ── Empty / error states ─────────────────────────────────────────────── */
export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  text?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-5 flex h-16 w-16 -rotate-6 items-center justify-center rounded-2xl border-2 border-ink bg-brand text-ink shadow-pop">{icon}</div>
      <h3 className="h3">{title}</h3>
      {text && <p className="mt-2 max-w-md text-muted">{text}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

/* ── Skeletons ────────────────────────────────────────────────────────── */
export function CardSkeleton() {
  return (
    <div className="card overflow-hidden">
      <div className="skeleton h-32 rounded-none border-b-2 border-ink" />
      <div className="space-y-3 p-5">
        <div className="skeleton h-5 w-16" />
        <div className="skeleton h-6 w-3/4" />
        <div className="skeleton h-4 w-full" />
        <div className="skeleton h-4 w-1/2" />
      </div>
    </div>
  );
}

export function RowSkeleton() {
  return (
    <div className="flex items-center gap-4 py-4">
      <div className="skeleton h-10 w-10 rounded-full" />
      <div className="flex-1 space-y-2">
        <div className="skeleton h-4 w-1/3" />
        <div className="skeleton h-3 w-1/4" />
      </div>
      <div className="skeleton h-8 w-20" />
    </div>
  );
}

/* ── Field wrapper ────────────────────────────────────────────────────── */
export function Field({
  label,
  error,
  helper,
  htmlFor,
  children,
}: {
  label: string;
  error?: string;
  helper?: React.ReactNode;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="label">
        {label}
      </label>
      {children}
      {error ? <p className="field-error">{error}</p> : helper ? <div className="helper">{helper}</div> : null}
    </div>
  );
}