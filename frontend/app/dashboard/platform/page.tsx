// File: frontend/app/dashboard/platform/page.tsx
"use client";

import { ArrowDownRight, BadgeCheck, Banknote, Info, Landmark, ShieldAlert, Wallet } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useToast } from "@/components/Toast";
import { ConfirmDialog, EmptyState, Field, RowSkeleton, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDate, naira } from "@/lib/format";
import { useFetch, useTitle } from "@/lib/hooks";
import type { Money } from "@/lib/types";

interface Bank {
  code: string;
  name: string;
}

interface Summary {
  campaigns: number;
  paid_transactions: number;
  total_collected_naira: Money;
  platform_earned_naira: Money;
  payment_fees_naira: Money;
  platform_withdrawn_naira: Money;
  available_naira: Money;
  organizers_balance_naira: Money;
  platform_fee_percent: number;
  payment_fee_percent: number;
}

interface PlatformWithdrawal {
  id: string;
  amount_naira: Money;
  bank_code: string;
  bank_name: string | null;
  account_number: string;
  account_name: string;
  status: "pending" | "processing" | "completed" | "failed";
  failure_reason: string | null;
  requested_by_name: string | null;
  created_at: string;
}

const MIN_WITHDRAWAL = 100;
const SAVED_ACCOUNT_KEY = "votepay_platform_payout_account";

const STATUS: Record<PlatformWithdrawal["status"], { label: string; cls: string }> = {
  pending: { label: "PENDING", cls: "bg-white text-ink" },
  processing: { label: "PROCESSING", cls: "bg-gold text-ink" },
  completed: { label: "PAID", cls: "bg-brand text-ink" },
  failed: { label: "FAILED", cls: "bg-danger text-white" },
};

export default function PlatformPage() {
  const { user } = useAuth();
  const toast = useToast();
  useTitle("Platform earnings · VotePay");
  const allowed = !!user?.is_platform_admin;

  const summary = useFetch<Summary>(() => api("/platform/summary", { auth: true }), [allowed]);
  const history = useFetch<PlatformWithdrawal[]>(() => api("/platform/withdrawals", { auth: true }), [allowed]);
  const banks = useFetch<Bank[]>(() => api("/banks", { auth: true }), []);

  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [amount, setAmount] = useState("");
  const [accountName, setAccountName] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);

  const available = Number(summary.data?.available_naira ?? 0);
  const bankName = banks.data?.find((b) => b.code === bankCode)?.name ?? "";
  const amountNum = Number(amount);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SAVED_ACCOUNT_KEY) || "{}");
      if (saved.bankCode) setBankCode(saved.bankCode);
      if (saved.accountNumber) setAccountNumber(saved.accountNumber);
    } catch {}
  }, []);

  // Look up the account name once there's a bank and 10 digits.
  useEffect(() => {
    setAccountName(null);
    setResolveError("");
    if (!bankCode || !/^\d{10}$/.test(accountNumber)) return;
    let cancelled = false;
    setResolving(true);
    api<{ account_name: string }>("/banks/resolve", {
      method: "POST",
      auth: true,
      body: { account_number: accountNumber, bank_code: bankCode },
    })
      .then((r) => !cancelled && setAccountName(r.account_name))
      .catch((e) => !cancelled && setResolveError((e as Error).message))
      .finally(() => !cancelled && setResolving(false));
    return () => {
      cancelled = true;
    };
  }, [bankCode, accountNumber]);

  // While a payout is in flight, refresh every 15 seconds.
  const inFlight = history.data?.some((w) => w.status === "pending" || w.status === "processing");
  useEffect(() => {
    if (!inFlight) return;
    const t = setInterval(() => {
      history.refresh();
      summary.refresh();
    }, 15000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inFlight]);

  function validate() {
    const e: Record<string, string> = {};
    if (!bankCode) e.bank = "Choose your bank.";
    if (!/^\d{10}$/.test(accountNumber)) e.account = "Enter your 10-digit account number.";
    else if (!accountName) e.account = resolveError || "We need to confirm this account first.";
    if (!amount || Number.isNaN(amountNum) || amountNum <= 0) e.amount = "Enter an amount.";
    else if (amountNum < MIN_WITHDRAWAL) e.amount = `The minimum withdrawal is ${naira(MIN_WITHDRAWAL)}.`;
    else if (amountNum > available) e.amount = `You can withdraw at most ${naira(available)}.`;
    else if (!/^\d+(\.\d{1,2})?$/.test(amount.trim())) e.amount = "Use at most 2 decimal places.";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function send() {
    setSending(true);
    try {
      await api("/platform/withdrawals", {
        method: "POST",
        auth: true,
        body: { amount_naira: Number(amountNum.toFixed(2)), account_number: accountNumber, bank_code: bankCode },
      });
      try {
        localStorage.setItem(SAVED_ACCOUNT_KEY, JSON.stringify({ bankCode, accountNumber }));
      } catch {}
      toast(`Withdrawal of ${naira(amountNum)} started`);
      setAmount("");
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setConfirming(false);
      setSending(false);
      history.refresh();
      summary.refresh();
    }
  }

  /* ── Access / loading ─────────────────────────────────────────────── */
  if (!allowed) {
    return (
      <EmptyState
        icon={<ShieldAlert className="h-6 w-6" />}
        title="Only the platform owner can open this page."
        text="Your email has to be listed in PLATFORM_ADMIN_EMAILS on the backend."
        action={
          <Link href="/dashboard" className="btn btn-primary">
            Back to dashboard
          </Link>
        }
      />
    );
  }
  if (summary.loading) {
    return (
      <div className="space-y-6">
        <div className="skeleton h-10 w-1/2" />
        <div className="skeleton h-40 w-full rounded-[22px]" />
        <div className="skeleton h-72 w-full rounded-[22px]" />
      </div>
    );
  }
  if (summary.error || !summary.data) {
    return (
      <EmptyState
        icon={<ShieldAlert className="h-6 w-6" />}
        title="We couldn't load the platform earnings."
        text={summary.error?.message}
        action={
          <button className="btn btn-primary" onClick={() => summary.refresh()}>
            Try again
          </button>
        }
      />
    );
  }

  const s = summary.data;

  return (
    <div className="max-w-[860px]">
      <h1 className="h2">Platform earnings</h1>
      <p className="mt-2 font-medium text-muted">
        VotePay&apos;s {s.platform_fee_percent}% fee from every campaign, after payment processing fees.
      </p>

      {/* ── Balance ───────────────────────────────────────────────── */}
      <div className="card mt-8 bg-brand p-6 md:p-7">
        <p className="flex items-center gap-2 text-sm font-bold">
          <Wallet className="h-4 w-4" /> Available to withdraw
        </p>
        <p className="num mt-1 text-5xl font-extrabold tracking-tight md:text-6xl">{naira(available)}</p>
        <div className="mt-5 grid gap-x-6 gap-y-2 border-t-2 border-dashed border-ink/20 pt-4 text-sm font-semibold sm:grid-cols-3">
          <span>
            Platform fees earned
            <span className="num block text-lg">{naira(s.platform_earned_naira)}</span>
          </span>
          <span>
            Bachs fees (~{s.payment_fee_percent}%)
            <span className="num block text-lg">− {naira(s.payment_fees_naira)}</span>
          </span>
          <span>
            Already withdrawn
            <span className="num block text-lg">− {naira(s.platform_withdrawn_naira)}</span>
          </span>
        </div>
      </div>

      {/* ── Stats ─────────────────────────────────────────────────── */}
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Total paid by voters & buyers" value={naira(s.total_collected_naira)} />
        <Stat label="Successful payments" value={s.paid_transactions.toLocaleString("en-NG")} sub={`${s.campaigns} campaigns`} />
        <Stat label="Owed to organizers" value={naira(s.organizers_balance_naira)} sub="Not yours — stays in Bachs for them" />
      </div>

      <p className="mt-4 flex gap-2 rounded-2xl border-2 border-dashed border-ink/25 bg-paper px-4 py-3 text-sm font-medium text-muted">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        Bachs fees are an estimate ({s.payment_fee_percent}% of every payment). Payout fees are charged by Bachs on top of each
        withdrawal, so keep a small amount in your Bachs balance.
      </p>

      {/* ── Form ──────────────────────────────────────────────────── */}
      <form
        noValidate
        onSubmit={(ev) => {
          ev.preventDefault();
          if (validate()) setConfirming(true);
        }}
        className="card mt-8 space-y-6 p-6 md:p-8"
      >
        <h2 className="h3 flex items-center gap-2">
          <Landmark className="h-6 w-6" /> Send to your bank
        </h2>

        <Field label="Bank" htmlFor="bank" error={errors.bank || (banks.error ? "We couldn't load banks. Refresh to try again." : undefined)}>
          <select
            id="bank"
            className={`input ${errors.bank ? "input-error" : ""}`}
            value={bankCode}
            onChange={(ev) => setBankCode(ev.target.value)}
            disabled={banks.loading}
          >
            <option value="">{banks.loading ? "Loading banks…" : "Choose your bank"}</option>
            {banks.data?.map((b) => (
              <option key={b.code} value={b.code}>
                {b.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Account number" htmlFor="acct" error={errors.account}>
          <input
            id="acct"
            inputMode="numeric"
            autoComplete="off"
            maxLength={10}
            className={`input num tracking-widest ${errors.account ? "input-error" : ""}`}
            placeholder="0123456789"
            value={accountNumber}
            onChange={(ev) => setAccountNumber(ev.target.value.replace(/\D/g, "").slice(0, 10))}
          />
        </Field>

        {resolving && (
          <p className="-mt-3 flex items-center gap-2 text-sm font-semibold text-muted">
            <Spinner className="h-4 w-4" /> Checking account…
          </p>
        )}
        {accountName && !resolving && (
          <div className="-mt-3 flex items-center gap-3 rounded-2xl border-2 border-ink bg-brand-tint px-4 py-3">
            <BadgeCheck className="h-5 w-5 shrink-0" />
            <div className="min-w-0">
              <p className="truncate font-display text-lg font-extrabold">{accountName}</p>
              <p className="text-xs font-semibold text-muted">{bankName}</p>
            </div>
          </div>
        )}
        {resolveError && !resolving && !errors.account && <p className="field-error -mt-3">{resolveError}</p>}

        <Field label="Amount (₦)" htmlFor="amount" error={errors.amount} helper={`Minimum ${naira(MIN_WITHDRAWAL)}.`}>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-bold text-muted">₦</span>
              <input
                id="amount"
                type="number"
                inputMode="decimal"
                min={MIN_WITHDRAWAL}
                step="0.01"
                className={`input num pl-9 ${errors.amount ? "input-error" : ""}`}
                placeholder="0.00"
                value={amount}
                onChange={(ev) => setAmount(ev.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn-secondary shrink-0"
              onClick={() => setAmount((Math.floor(available * 100) / 100).toFixed(2))}
              disabled={available < MIN_WITHDRAWAL}
            >
              Withdraw all
            </button>
          </div>
        </Field>

        <button type="submit" className="btn btn-primary w-full" disabled={available < MIN_WITHDRAWAL}>
          <Banknote className="h-5 w-5" />
          {amountNum > 0 ? `Withdraw ${naira(amountNum)}` : "Withdraw"}
        </button>
        {available < MIN_WITHDRAWAL && (
          <p className="-mt-3 text-center text-sm font-semibold text-muted">
            You need at least {naira(MIN_WITHDRAWAL)} available to withdraw.
          </p>
        )}
      </form>

      {/* ── History ───────────────────────────────────────────────── */}
      <section className="mt-10">
        <h2 className="h3">Withdrawal history</h2>
        <div className="card mt-4 px-5">
          {history.loading ? (
            <>
              <RowSkeleton />
              <RowSkeleton />
            </>
          ) : !history.data?.length ? (
            <p className="py-10 text-center font-semibold text-muted">No platform withdrawals yet.</p>
          ) : (
            <ul className="divide-y-2 divide-dashed divide-ink/10">
              {history.data.map((w) => (
                <li key={w.id} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="num flex items-center gap-1.5 text-xl font-extrabold">
                      <ArrowDownRight className="h-5 w-5" />
                      {naira(w.amount_naira)}
                    </p>
                    <p className="truncate text-sm font-medium text-muted">
                      {w.account_name} · {w.bank_name || w.bank_code} · ••••{w.account_number.slice(-4)}
                    </p>
                    <p className="text-xs text-muted">
                      {fmtDate(w.created_at)}
                      {w.requested_by_name ? ` · by ${w.requested_by_name}` : ""}
                    </p>
                    {w.status === "failed" && w.failure_reason && (
                      <p className="mt-1 text-sm font-semibold text-danger">
                        {w.failure_reason}. The money is back in the platform balance.
                      </p>
                    )}
                  </div>
                  <span
                    className={`w-fit shrink-0 rounded-full border-2 border-ink px-2.5 py-0.5 font-display text-[11px] font-extrabold tracking-wider shadow-[2px_2px_0_0_#0D0D0D] ${STATUS[w.status].cls}`}
                  >
                    {STATUS[w.status].label}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        {inFlight && (
          <p className="mt-3 text-sm font-medium text-muted">Bank transfers usually arrive within minutes. This page updates on its own.</p>
        )}
      </section>

      <ConfirmDialog
        open={confirming}
        title={`Send ${naira(amountNum)} to ${accountName ?? ""}?`}
        body={`${bankName} · ${accountNumber}. Once the bank accepts the transfer it can't be reversed, so check the name and number.`}
        confirmLabel={`Send ${naira(amountNum)}`}
        loading={sending}
        onClose={() => setConfirming(false)}
        onConfirm={send}
      />
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card p-5">
      <p className="text-sm font-semibold text-muted">{label}</p>
      <p className="num mt-1 font-display text-2xl font-extrabold">{value}</p>
      {sub && <p className="mt-1 text-xs font-medium text-muted">{sub}</p>}
    </div>
  );
}