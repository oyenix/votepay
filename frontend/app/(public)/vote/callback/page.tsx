"use client";

import { CheckCircle2, Copy, HelpCircle, RotateCcw, XCircle } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/Toast";
import { Spinner } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { naira } from "@/lib/format";
import { useTitle } from "@/lib/hooks";
import type { TransactionStatus } from "@/lib/types";

const POLL_MS = 3000;
const MAX_MS = 120000;

type View = "pending" | "successful" | "failed" | "refunded" | "timeout" | "notfound";

export default function CallbackPage() {
  return (
    <Suspense fallback={<Shell><PendingView /></Shell>}>
      <Callback />
    </Suspense>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-dots"><div className="container-x flex min-h-[70vh] items-center justify-center py-16">
      <div className="card relative w-full max-w-[480px] p-8 text-center animate-pop">{children}</div>
    </div></div>
  );
}

function PendingView() {
  return (
    <>
      <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border-2 border-ink bg-gold shadow-pop">
        <Spinner className="h-10 w-10 text-ink" />
      </div>
      <h2 className="h2 mt-6">Confirming your payment…</h2>
      <p className="mt-3 text-muted">This usually takes a few seconds. Please don&apos;t close this page.</p>
    </>
  );
}

function Callback() {
  useTitle("Payment status · VotePay");
  const toast = useToast();
  const params = useSearchParams();
  const txRef = params.get("tx_ref") || "";
  const [view, setView] = useState<View>(txRef ? "pending" : "notfound");
  const [tx, setTx] = useState<TransactionStatus | null>(null);
  const [candidateName, setCandidateName] = useState("your candidate");
  const [campaignId, setCampaignId] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    try {
      const last = JSON.parse(sessionStorage.getItem("votepay_last_vote") || "{}");
      if (last.tx_ref === txRef && last.candidate_name) setCandidateName(last.candidate_name);
      if (last.campaign_id) setCampaignId(last.campaign_id);
    } catch {}
  }, [txRef]);

  const startPolling = useCallback(() => {
    if (!txRef) return;
    if (timer.current) clearInterval(timer.current);
    setView("pending");
    const started = Date.now();

    const check = async () => {
      try {
        const res = await api<TransactionStatus>(`/votes/status/${encodeURIComponent(txRef)}`);
        setTx(res);
        setCampaignId(res.campaign_id);
        if (res.status !== "pending") {
          setView(res.status);
          if (timer.current) clearInterval(timer.current);
          return;
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          setView("notfound");
          if (timer.current) clearInterval(timer.current);
          return;
        }
      }
      if (Date.now() - started >= MAX_MS) {
        setView("timeout");
        if (timer.current) clearInterval(timer.current);
      }
    };

    check();
    timer.current = setInterval(check, POLL_MS);
  }, [txRef]);

  useEffect(() => {
    startPolling();
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [startPolling]);

  const campaignHref = campaignId ? `/c/${campaignId}` : "/campaigns";

  return (
    <Shell>
      {view === "pending" && <PendingView />}

      {view === "successful" && tx && (
        <>
          <Confetti />
          <div className="relative mx-auto flex h-20 w-20 -rotate-6 items-center justify-center rounded-full border-2 border-ink bg-brand shadow-pop">
            <CheckCircle2 className="h-11 w-11 text-ink" strokeWidth={2.5} />
          </div>
          <h2 className="h2 mt-6">Your votes are in! 🎉</h2>
          <p className="mt-3 text-muted">
            {tx.vote_quantity} vote(s) for {candidateName} have been counted.
          </p>
          <dl className="mt-6 divide-y-2 divide-dashed divide-ink/15 rounded-2xl border-2 border-ink bg-paper text-left text-sm">
            <Row label="Amount paid" value={naira(tx.amount_naira)} />
            <Row label="Votes" value={String(tx.vote_quantity)} />
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-muted">Reference</dt>
              <dd className="flex min-w-0 items-center gap-2">
                <span className="num truncate font-semibold">{tx.tx_ref}</span>
                <button
                  aria-label="Copy reference"
                  className="rounded-md p-1 text-muted hover:bg-paper hover:text-ink"
                  onClick={() => navigator.clipboard?.writeText(tx.tx_ref).then(() => toast("Reference copied"))}
                >
                  <Copy className="h-4 w-4" />
                </button>
              </dd>
            </div>
          </dl>
          <div className="mt-6 flex flex-col gap-3">
            <Link href={`/c/${tx.campaign_id}/results`} className="btn btn-primary w-full">
              See live results
            </Link>
            <Link href={`/c/${tx.campaign_id}`} className="btn btn-secondary w-full">
              Vote again
            </Link>
          </div>
        </>
      )}

      {view === "failed" && (
        <>
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border-2 border-ink bg-danger shadow-pop">
            <XCircle className="h-11 w-11 text-white" strokeWidth={2.5} />
          </div>
          <h2 className="h2 mt-6">Payment not completed</h2>
          <p className="mt-3 text-muted">
            Your payment didn&apos;t go through, so no votes were counted. You have not been charged for this vote.
          </p>
          <Link href={campaignHref} className="btn btn-primary mt-6 w-full">
            Try again
          </Link>
        </>
      )}

      {view === "refunded" && (
        <>
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border-2 border-ink bg-white shadow-pop">
            <RotateCcw className="h-10 w-10 text-ink" />
          </div>
          <h2 className="h2 mt-6">Payment refunded</h2>
          <p className="mt-3 text-muted">This payment was refunded, so no votes were counted.</p>
          <Link href={campaignHref} className="btn btn-secondary mt-6 w-full">
            Back to campaign
          </Link>
        </>
      )}

      {view === "timeout" && (
        <>
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border-2 border-ink bg-gold shadow-pop">
            <HelpCircle className="h-10 w-10 text-ink" />
          </div>
          <h2 className="h2 mt-6">Still confirming…</h2>
          <p className="mt-3 text-muted">
            Your payment is taking longer than usual. If you were charged, your votes will be added automatically once
            the payment clears. Keep your reference: <span className="num font-semibold text-ink">{txRef}</span>
          </p>
          <button className="btn btn-primary mt-6 w-full" onClick={startPolling}>
            Check again
          </button>
        </>
      )}

      {view === "notfound" && (
        <>
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border-2 border-ink bg-white shadow-pop">
            <HelpCircle className="h-10 w-10 text-ink" />
          </div>
          <h2 className="h2 mt-6">We couldn&apos;t find this payment</h2>
          <p className="mt-3 text-muted">The payment reference is missing or invalid.</p>
          <Link href="/campaigns" className="btn btn-primary mt-6 w-full">
            Explore campaigns
          </Link>
        </>
      )}
    </Shell>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between px-4 py-3">
      <dt className="text-muted">{label}</dt>
      <dd className="num font-semibold">{value}</dd>
    </div>
  );
}

function Confetti() {
  const colors = ["#C6FF3D", "#FFD23F", "#FF5CA8", "#8B5CF6", "#4CC9FF"];
  const pieces = Array.from({ length: 28 }, (_, i) => {
    const angle = (i / 28) * Math.PI * 2;
    const dist = 120 + (i % 5) * 30;
    return {
      x: `${Math.cos(angle) * dist}px`,
      y: `${Math.sin(angle) * dist - 60}px`,
      color: colors[i % colors.length],
      delay: `${(i % 6) * 30}ms`,
    };
  });
  return (
    <div className="pointer-events-none absolute left-1/2 top-24" aria-hidden>
      {pieces.map((p, i) => (
        <span
          key={i}
          className="absolute h-2.5 w-1.5 animate-confetti rounded-sm"
          style={{ background: p.color, animationDelay: p.delay, ["--x" as string]: p.x, ["--y" as string]: p.y }}
        />
      ))}
    </div>
  );
}