// File: frontend/app/(public)/bid/[bidId]/page.tsx
"use client";

import { AlertTriangle, CheckCircle2, CreditCard, Crown, Gavel, Hourglass, ListChecks, RotateCcw, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/Toast";
import { Field, Spinner } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { countdown, fmtDate, naira } from "@/lib/format";
import { useNow, useTitle } from "@/lib/hooks";
import type { Bid, BidPayResponse } from "@/lib/types";

const FAST_MS = 3000;   // while a payment is being confirmed
const SLOW_MS = 20000;  // while bidding is open (to see if you're outbid)

export default function BidPage() {
  return (
    <Suspense fallback={<Shell><Loading /></Shell>}>
      <BidView />
    </Suspense>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-dots">
      <div className="container-x flex min-h-[70vh] items-start justify-center py-12 md:py-16">
        <div className="w-full max-w-[520px] space-y-5">{children}</div>
      </div>
    </div>
  );
}

function Loading() {
  return (
    <div className="card p-8 text-center">
      <Spinner className="mx-auto h-8 w-8" />
    </div>
  );
}

function BidView() {
  useTitle("My bid · VotePay");
  const { bidId } = useParams<{ bidId: string }>();
  const params = useSearchParams();
  const txRef = params.get("tx_ref");
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const now = useNow(1000);
  const [bid, setBid] = useState<Bid | null>(null);
  const [error, setError] = useState("");

  // Bids belong to a member account: send visitors to log in first.
  useEffect(() => {
    if (!authLoading && !user) {
      router.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    }
  }, [authLoading, user, router]);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const q = txRef ? `?${new URLSearchParams({ tx_ref: txRef })}` : "";
      setBid(await api<Bid>(`/bids/${bidId}${q}`, { auth: true }));
      setError("");
    } catch (err) {
      setError(err instanceof ApiError && err.status === 404 ? "notfound" : (err as Error).message);
    }
  }, [bidId, txRef, user]);

  const confirming = bid?.deposit_status === "pending" || bid?.balance_status === "pending";
  useEffect(() => {
    load();
    if (!user) return;
    const t = setInterval(load, confirming ? FAST_MS : SLOW_MS);
    return () => clearInterval(t);
  }, [load, user, confirming]);

  if (authLoading || !user) return <Shell><Loading /></Shell>;

  if (error === "notfound") {
    return (
      <Shell>
        <div className="card p-8 text-center">
          <h1 className="h2">Bid not found</h1>
          <p className="mt-3 text-muted">This bid doesn&apos;t belong to the account you&apos;re logged in with.</p>
          <Link href="/dashboard/bids" className="btn btn-primary mt-5">
            See my bids
          </Link>
        </div>
      </Shell>
    );
  }

  if (!bid) {
    return (
      <Shell>
        {error ? (
          <div className="card p-8 text-center">
            <p className="font-semibold text-danger">{error}</p>
            <button className="btn btn-secondary mt-4" onClick={load}>
              <RotateCcw className="h-4 w-4" /> Try again
            </button>
          </div>
        ) : (
          <Loading />
        )}
      </Shell>
    );
  }

  const ends = bid.bidding_ends_at ? countdown(bid.bidding_ends_at, now) : null;
  const payLeft = bid.pay_by ? countdown(bid.pay_by, now) : null;

  return (
    <Shell>
      <div className="card p-6 md:p-8">
        <div className="flex items-start gap-3">
          <span className="flex h-12 w-12 shrink-0 -rotate-6 items-center justify-center rounded-xl border-2 border-ink bg-gold shadow-pop">
            <Gavel className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <h1 className="h3">{bid.award_title}</h1>
            <Link href={`/c/${bid.campaign_id}`} className="text-sm font-medium text-muted underline-offset-2 hover:underline">
              {bid.campaign_title}
            </Link>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3">
          <Stat label="Your bid" value={naira(bid.amount_naira)} />
          <Stat label="Highest bid" value={bid.highest_naira != null ? naira(bid.highest_naira) : "—"} />
          <Stat label="Deposit paid" value={naira(bid.deposit_naira)} />
          <Stat label="Left to pay if you win" value={naira(bid.balance_naira)} />
        </div>
        <p className="mt-3 text-sm text-muted">On the award: <span className="font-semibold text-ink">{bid.winner_name}</span></p>
      </div>

      <StatusCard bid={bid} ends={ends} payLeft={payLeft} onChanged={load} />

      <Link href="/dashboard/bids" className="btn btn-secondary w-full">
        <ListChecks className="h-4 w-4" /> All my bids and awards
      </Link>
    </Shell>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border-2 border-ink bg-white p-3">
      <p className="text-xs font-bold uppercase tracking-wide text-muted">{label}</p>
      <p className="num mt-0.5 text-xl font-extrabold">{value}</p>
    </div>
  );
}

function StatusCard({ bid, ends, payLeft, onChanged }: { bid: Bid; ends: string | null; payLeft: string | null; onChanged: () => void }) {
  const d = bid.deposit_status;

  if (d === "pending") return <Notice tone="wait" icon={<Spinner className="h-5 w-5" />} title="Confirming your deposit…" text="This usually takes a few seconds. Your bid counts once the deposit is confirmed." />;
  if (d === "failed") {
    return (
      <Notice tone="bad" icon={<AlertTriangle className="h-5 w-5" />} title="Your deposit didn't go through" text="Your bid wasn't placed. You can try again from the campaign page.">
        <Link href={`/c/${bid.campaign_id}`} className="btn btn-primary btn-sm mt-3">Back to the awards</Link>
      </Notice>
    );
  }
  if (bid.balance_status === "pending" && !bid.must_pay)
    return <Notice tone="wait" icon={<Spinner className="h-5 w-5" />} title="Confirming your payment…" text="Please keep this page open." />;
  if (bid.balance_status === "paid" || d === "applied")
    return <Notice tone="good" icon={<Crown className="h-5 w-5" />} title={`You won ${bid.award_title}!`} text={`Payment complete. The award now shows ${bid.winner_name} as the winner.`} />;
  if (bid.must_pay) return <PayCard bid={bid} payLeft={payLeft} />;
  if (d === "forfeited")
    return <Notice tone="bad" icon={<AlertTriangle className="h-5 w-5" />} title="Deposit forfeited" text={bid.note || "You didn't pay the rest in time, so your deposit was forfeited."} />;
  if (d === "refunding" || d === "refunded" || d === "refund_failed")
    return <Notice tone="info" icon={<RotateCcw className="h-5 w-5" />} title={d === "refunding" ? "Refunding your deposit" : "Deposit refunded"} text={bid.note || "You didn't win this time, so your deposit is on its way back to you."} />;
  if (bid.award_state === "open") return <RaiseCard bid={bid} ends={ends} onChanged={onChanged} />;
  if (bid.award_state === "awaiting_payment" || bid.award_state === "awaiting_creator")
    return <Notice tone="info" icon={<Hourglass className="h-5 w-5" />} title="Bidding closed: you're the runner-up" text="Your deposit is held for now. If the winner doesn't pay, the organizer may offer the award to you. Otherwise your deposit is refunded." />;
  return <Notice tone="info" icon={<Hourglass className="h-5 w-5" />} title="Bidding has closed" text="Your deposit will be refunded." />;
}

function RaiseCard({ bid, ends, onChanged }: { bid: Bid; ends: string | null; onChanged: () => void }) {
  const toast = useToast();
  const min = Number(bid.min_next_naira);
  const [amount, setAmount] = useState(String(min));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => setAmount(String(min)), [min]);

  async function raise(e: React.FormEvent) {
    e.preventDefault();
    const v = Number(amount);
    if (!Number.isFinite(v) || v < min) return setErr(`Bid at least ${naira(min)}.`);
    setBusy(true);
    setErr("");
    try {
      await api<Bid>(`/bids/${bid.id}/raise`, { method: "POST", auth: true, body: { amount_naira: Number(v.toFixed(2)) } });
      toast(`Your bid is now ${naira(v)}`);
      onChanged();
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`card p-6 ${bid.is_leading ? "bg-brand-tint" : "bg-amber-50"}`}>
      <p className="flex items-center gap-2 font-display text-xl font-extrabold">
        {bid.is_leading ? <CheckCircle2 className="h-5 w-5" /> : <TrendingUp className="h-5 w-5" />}
        {bid.is_leading ? "You're the highest bidder" : "You've been outbid"}
      </p>
      <p className="mt-1 text-sm font-medium text-muted">
        {ends ? `Bidding closes in ${ends}.` : bid.bidding_ends_at ? `Bidding closes ${fmtDate(bid.bidding_ends_at)}.` : ""} Raising your bid is free.
      </p>
      <form onSubmit={raise} noValidate className="mt-4 space-y-3">
        <Field label="New bid (₦)" htmlFor="raise" error={err} helper={`At least ${naira(min)}`}>
          <input id="raise" type="number" inputMode="decimal" min={min} step={1000} className="input num" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <button className="btn btn-primary w-full" disabled={busy}>
          {busy && <Spinner className="h-4 w-4" />} Raise my bid
        </button>
      </form>
    </div>
  );
}

function PayCard({ bid, payLeft }: { bid: Bid; payLeft: string | null }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function pay() {
    setBusy(true);
    setErr("");
    try {
      const res = await api<BidPayResponse>(`/bids/${bid.id}/pay`, { method: "POST", auth: true });
      window.location.href = res.payment_link;
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="card bg-gold p-6">
      <p className="flex items-center gap-2 font-display text-2xl font-extrabold">
        <Crown className="h-6 w-6" /> You won the bidding!
      </p>
      <p className="mt-2 font-medium">
        Pay the remaining <span className="num font-extrabold">{naira(bid.balance_naira)}</span> to claim the award.
        {payLeft ? ` You have ${payLeft} left.` : bid.pay_by ? ` Deadline: ${fmtDate(bid.pay_by)}.` : ""}
      </p>
      <p className="mt-2 text-sm font-semibold">If you don&apos;t pay in time, you lose your {naira(bid.deposit_naira)} deposit.</p>
      {err && <p className="mt-3 text-sm font-semibold text-danger">{err}</p>}
      <button className="btn btn-primary mt-4 w-full bg-white" onClick={pay} disabled={busy}>
        {busy ? <Spinner className="h-5 w-5" /> : <CreditCard className="h-5 w-5" />} Pay {naira(bid.balance_naira)}
      </button>
    </div>
  );
}

function Notice({
  tone,
  icon,
  title,
  text,
  children,
}: {
  tone: "good" | "bad" | "info" | "wait";
  icon: React.ReactNode;
  title: string;
  text: string;
  children?: React.ReactNode;
}) {
  const bg = { good: "bg-brand", bad: "bg-red-50", info: "bg-white", wait: "bg-white" }[tone];
  return (
    <div className={`card p-6 ${bg}`}>
      <p className="flex items-center gap-2 font-display text-xl font-extrabold">
        {icon} {title}
      </p>
      <p className="mt-2 font-medium text-ink/80">{text}</p>
      {children}
    </div>
  );
}