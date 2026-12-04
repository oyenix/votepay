// File: frontend/components/BidModal.tsx
"use client";

import { AlertTriangle, CreditCard, Gavel, Lock } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { saveBid } from "@/lib/bids";
import { naira } from "@/lib/format";
import type { Award, BidCreateResponse } from "@/lib/types";
import { Field, Modal, Spinner } from "./ui";

const PHONE_RE = /^\+?[0-9]{10,15}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BUYER_KEY = "votepay_voter";
const DEPOSIT = 0.7;
const STEP = 1000;

interface Props {
  award: Award | null;
  campaignTitle: string;
  onClose: () => void;
}

/** Smallest bid allowed: the minimum, or ₦1,000 above the highest bid. */
export function minBid(a: Award): number {
  return a.highest_bid_naira != null ? Number(a.highest_bid_naira) + STEP : Number(a.price_naira);
}

export function BidModal({ award, campaignTitle, onClose }: Props) {
  const [amount, setAmount] = useState("");
  const [winner, setWinner] = useState("");
  const [winnerTouched, setWinnerTouched] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!award) return;
    setAmount(String(minBid(award)));
    setErrors({});
    setApiError("");
    setLoading(false);
    setWinnerTouched(false);
    try {
      const saved = JSON.parse(localStorage.getItem(BUYER_KEY) || "{}");
      setName(saved.name || "");
      setEmail(saved.email || "");
      setPhone(saved.phone || "");
      setWinner(saved.name || "");
    } catch {
      setWinner("");
    }
  }, [award]);

  if (!award) return null;
  const min = minBid(award);
  const value = Number(amount);
  const deposit = Number.isFinite(value) && value > 0 ? Math.ceil(value * DEPOSIT * 100) / 100 : 0;

  function validate() {
    const e: Record<string, string> = {};
    if (!amount || !Number.isFinite(value)) e.amount = "Enter your bid.";
    else if (value < min) e.amount = `Your bid must be at least ${naira(min)}.`;
    else if (!/^\d+(\.\d{1,2})?$/.test(amount.trim())) e.amount = "Use at most 2 decimal places.";
    if (winner.trim().length < 2) e.winner = "Enter the winner's name (at least 2 characters).";
    if (name.trim().length < 2) e.name = "Enter your full name (at least 2 characters).";
    if (!EMAIL_RE.test(email.trim())) e.email = "Enter a valid email address.";
    if (phone.trim() && !PHONE_RE.test(phone.trim())) e.phone = "Enter a valid phone number, e.g. +2348012345678.";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (!award || !validate()) return;
    setLoading(true);
    setApiError("");
    const buyer = { name: name.trim(), email: email.trim(), phone: phone.trim() };
    try {
      localStorage.setItem(BUYER_KEY, JSON.stringify(buyer));
    } catch {}
    try {
      const res = await api<BidCreateResponse>(`/awards/${award.id}/bids`, {
        method: "POST",
        body: {
          bidder_name: buyer.name,
          bidder_email: buyer.email,
          bidder_phone: buyer.phone || null,
          winner_name: winner.trim(),
          amount_naira: Number(value.toFixed(2)),
        },
      });
      saveBid(res.bid_id, res.key, award.id, award.campaign_id);
      window.location.href = res.payment_link;
    } catch (err) {
      setApiError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <Modal open={!!award} onClose={onClose} title={`Bid on ${award.title}`}>
      <div className="flex items-start gap-3 pr-8">
        <span className="flex h-12 w-12 shrink-0 -rotate-6 items-center justify-center rounded-xl border-2 border-ink bg-gold shadow-pop">
          <Gavel className="h-6 w-6" />
        </span>
        <div>
          <h2 className="h3">{award.title}</h2>
          <p className="text-sm text-muted">{campaignTitle}</p>
        </div>
      </div>

      <form onSubmit={submit} noValidate className="mt-6 space-y-5">
        <Field
          label="Your bid (₦)"
          htmlFor="bid-amount"
          error={errors.amount}
          helper={
            award.highest_bid_naira != null
              ? `Highest bid is ${naira(award.highest_bid_naira)}. Bid at least ${naira(min)}.`
              : `Minimum bid is ${naira(min)}.`
          }
        >
          <div className="relative">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-semibold text-muted">₦</span>
            <input
              id="bid-amount"
              type="number"
              inputMode="decimal"
              min={min}
              step={STEP}
              className={`input num pl-9 ${errors.amount ? "input-error" : ""}`}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
        </Field>

        <div className="flex items-baseline justify-between rounded-2xl border-2 border-ink bg-white p-4">
          <span className="font-semibold">Deposit to pay now (70%)</span>
          <span className="num text-2xl font-extrabold">{naira(deposit)}</span>
        </div>

        <Field label="Winner's name" htmlFor="bid-winner" error={errors.winner} helper="This name goes on the award if you win.">
          <input
            id="bid-winner"
            className={`input ${errors.winner ? "input-error" : ""}`}
            placeholder="e.g. Tunde Bakare"
            value={winner}
            onChange={(e) => {
              setWinner(e.target.value);
              setWinnerTouched(true);
            }}
          />
        </Field>
        <Field label="Your full name" htmlFor="bid-name" error={errors.name}>
          <input
            id="bid-name"
            autoComplete="name"
            className={`input ${errors.name ? "input-error" : ""}`}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!winnerTouched) setWinner(e.target.value);
            }}
          />
        </Field>
        <Field label="Email address" htmlFor="bid-email" error={errors.email}>
          <input
            id="bid-email"
            type="email"
            autoComplete="email"
            className={`input ${errors.email ? "input-error" : ""}`}
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Phone number (optional)" htmlFor="bid-phone" error={errors.phone}>
          <input
            id="bid-phone"
            type="tel"
            autoComplete="tel"
            className={`input ${errors.phone ? "input-error" : ""}`}
            placeholder="+2348012345678"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </Field>

        <ul className="space-y-1.5 rounded-xl bg-gold/20 px-4 py-3 text-sm font-medium">
          <li>• You pay 70% of this first bid now. Raising your bid later is free.</li>
          <li>• If you don&apos;t win, your deposit is refunded when bidding closes.</li>
          <li>• If you win, you have 48 hours to pay the rest. If you don&apos;t, you lose your deposit.</li>
        </ul>

        {apiError && (
          <div className="flex items-start gap-2 rounded-xl border-2 border-danger bg-red-50 p-3 text-sm font-semibold text-danger">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {apiError}
          </div>
        )}

        <button type="submit" className="btn btn-primary w-full" disabled={loading}>
          {loading ? (
            <>
              <Spinner className="h-5 w-5" /> Redirecting to payment…
            </>
          ) : (
            <>
              <CreditCard className="h-5 w-5" /> Pay {naira(deposit)} deposit
            </>
          )}
        </button>
        <p className="flex items-start justify-center gap-1.5 text-center text-xs text-muted">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Secured by Bachs. Your bid counts as soon as the deposit is confirmed.
        </p>
      </form>
    </Modal>
  );
}